import { mkdir, readFile, writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import { env } from "../config/keys.js";

// Dry run (reads only):  npx tsx src/scripts/migrateMultiBusiness.ts --db=DB_NAME
// Apply:                 npx tsx src/scripts/migrateMultiBusiness.ts --db=DB_NAME --apply --confirm=DB_NAME

type Doc = Record<string, any>;

const args = process.argv.slice(2);
const getArg = (name: string): string | undefined =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const dbName = getArg("db");
const apply = args.includes("--apply");
const deleteOrphans = args.includes("--delete-orphans");

const log = (message: string): void => console.log(message);

const serialise = (docs: Doc[]): string => {
  try {
    const { EJSON } = (mongoose.mongo as any).BSON;
    return EJSON.stringify(docs, undefined, 2);
  } catch {
    return JSON.stringify(docs, null, 2);
  }
};

const main = async (): Promise<void> => {
  if (!dbName) {
    log(
      "Missing --db=NAME. Example: npx tsx src/scripts/migrateMultiBusiness.ts --db=NAME",
    );
    process.exit(1);
  }
  if (apply && getArg("confirm") !== dbName) {
    log(
      `Refusing to apply. Add --confirm=${dbName} to prove this is the database you mean.`,
    );
    process.exit(1);
  }

  await mongoose.connect(env.MONGO_URI, { dbName });
  const db = mongoose.connection.db!;
  log(
    `Database: ${dbName}   Mode: ${apply ? "APPLY" : "DRY RUN (nothing is changed)"}`,
  );

  const users: Doc[] = await db
    .collection("users")
    .find({}, { projection: { businessId: 1, onboardingStep: 1 } })
    .toArray();
  const businesses: Doc[] = await db
    .collection("businesses")
    .find({})
    .toArray();
  const subscriptions: Doc[] = await db
    .collection("subscriptions")
    .find({})
    .toArray();

  const userById = new Map(users.map((u) => [String(u._id), u]));
  const usersByBusiness = new Map<string, Doc[]>();
  for (const user of users) {
    if (!user.businessId) continue;
    const key = String(user.businessId);
    usersByBusiness.set(key, [...(usersByBusiness.get(key) ?? []), user]);
  }

  // Businesses: fill in the owner and the business's own progress
  const ownerOf = new Map<string, string>();
  const orphans: string[] = [];
  const conflicts: string[] = [];
  const businessOps: any[] = [];

  for (const business of businesses) {
    const id = String(business._id);
    let owner: string | undefined = business.owner
      ? String(business.owner)
      : undefined;
    const set: Doc = {};

    if (!owner) {
      const candidates = usersByBusiness.get(id) ?? [];
      if (candidates.length === 1) {
        owner = String(candidates[0]._id);
        set.owner = candidates[0]._id;
      } else if (candidates.length === 0) {
        orphans.push(id);
      } else {
        conflicts.push(
          `business ${id} is the active business of ${candidates.length} users`,
        );
      }
    }
    if (owner) ownerOf.set(id, owner);

    if (business.onboardingStep === undefined) {
      const ownerUser = owner ? userById.get(owner) : undefined;
      const userStep =
        ownerUser && String(ownerUser.businessId) === id
          ? Number(ownerUser.onboardingStep ?? 0)
          : 0;
      set.onboardingStep = Math.min(userStep, 3);
    }

    if (Object.keys(set).length) {
      businessOps.push({
        updateOne: { filter: { _id: business._id }, update: { $set: set } },
      });
    }
  }

  // Subscriptions: the owner of the business becomes the subscription's user
  const usersWithSub = new Set<string>(
    subscriptions.filter((s) => s.userId).map((s) => String(s.userId)),
  );
  const unresolvedSubs: string[] = [];
  const subOps: any[] = [];

  for (const sub of subscriptions) {
    if (sub.userId) continue;
    const owner = ownerOf.get(String(sub.businessId));
    if (!owner) {
      unresolvedSubs.push(String(sub._id));
      continue;
    }
    if (usersWithSub.has(owner)) {
      conflicts.push(
        `user ${owner} would get two subscriptions (subscription ${sub._id})`,
      );
      continue;
    }
    usersWithSub.add(owner);
    subOps.push({
      updateOne: {
        filter: { _id: sub._id },
        update: {
          $set: { userId: new mongoose.Types.ObjectId(owner) },
          $unset: { businessId: "" },
        },
      },
    });
  }

  // Old unique indexes that Mongoose will never remove by itself
  const oldIndexes = [
    { collection: "businesses", name: "owner_1" },
    { collection: "subscriptions", name: "businessId_1" },
    { collection: "payments", name: "one_pending_payment_per_business" },
  ];
  const indexesToDrop: typeof oldIndexes = [];
  for (const item of oldIndexes) {
    const present = (
      await db
        .collection(item.collection)
        .indexes()
        .catch(() => [])
    ).some((i) => i.name === item.name);
    if (present) indexesToDrop.push(item);
  }

  log(
    `\nFound: ${users.length} users, ${businesses.length} businesses, ${subscriptions.length} subscriptions`,
  );
  log(`Businesses to update (owner and/or progress): ${businessOps.length}`);
  log(`Subscriptions to convert to userId: ${subOps.length}`);
  log(
    `Old indexes to drop: ${indexesToDrop.map((i) => `${i.collection}.${i.name}`).join(", ") || "none"}`,
  );
  if (orphans.length) {
    log(
      `Businesses with no owner and no user pointing at them (left alone; delete by hand if junk): ${orphans.length}`,
    );
    log(`  ${orphans.join(", ")}`);
  }
  if (unresolvedSubs.length) {
    log(
      `PROBLEM: subscriptions whose business has no owner: ${unresolvedSubs.join(", ")}`,
    );
  }
  for (const conflict of conflicts) log(`PROBLEM: ${conflict}`);

  if (!apply) {
    log("\nDry run finished. Nothing was changed.");
    return;
  }
  if (conflicts.length || unresolvedSubs.length) {
    log("\nNot applying: fix the PROBLEM lines above first.");
    return;
  }

  // 1. Backup (do NOT commit this folder: it holds business data)
  const folder = `backups/${dbName}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  await mkdir(folder, { recursive: true });
  await writeFile(`${folder}/businesses.json`, serialise(businesses));
  await writeFile(`${folder}/subscriptions.json`, serialise(subscriptions));
  log(`\nBackup written to ${folder}`);

  // Read the backup back. If it is incomplete, stop here: nothing has been changed yet.
  for (const [file, expected] of [
    ["businesses.json", businesses.length],
    ["subscriptions.json", subscriptions.length],
  ] as const) {
    const saved = JSON.parse(await readFile(`${folder}/${file}`, "utf8"));
    if (!Array.isArray(saved) || saved.length !== expected) {
      throw new Error(`Backup check failed for ${file}. Nothing was changed.`);
    }
  }
  log("Backup verified");

  // 2. Drop the old indexes BEFORE converting (many documents would otherwise look like duplicates)
  for (const item of indexesToDrop) {
    await db.collection(item.collection).dropIndex(item.name);
    log(`Dropped ${item.collection}.${item.name}`);
  }

  // Businesses nobody owns and nobody uses: delete them (they are in the backup above).
  // Left alone, two of them with the same name would stop the new unique index from building.
  if (deleteOrphans && orphans.length) {
    const result = await db.collection("businesses").deleteMany({
      _id: { $in: orphans.map((id) => new mongoose.Types.ObjectId(id)) },
    });
    log(
      `Deleted ${result.deletedCount} orphan businesses (they are in the backup)`,
    );
  }

  // 3. Convert the data
  if (businessOps.length)
    await db.collection("businesses").bulkWrite(businessOps);
  if (subOps.length) await db.collection("subscriptions").bulkWrite(subOps);
  log(
    `Updated ${businessOps.length} businesses and ${subOps.length} subscriptions`,
  );

  // 4. Create the new indexes (autoIndex is off in production)
  const newIndexes = [
    {
      collection: "businesses",
      keys: { owner: 1, name: 1 },
      options: {
        unique: true,
        name: "owner_name_unique",
        collation: { locale: "en", strength: 2 },
      },
    },
    {
      collection: "subscriptions",
      keys: { userId: 1 },
      options: { unique: true, name: "userId_1" },
    },
    {
      collection: "payments",
      keys: { userId: 1 },
      options: {
        unique: true,
        name: "one_pending_payment_per_user",
        partialFilterExpression: { status: "pending" },
      },
    },
  ];
  for (const item of newIndexes) {
    try {
      await db
        .collection(item.collection)
        .createIndex(item.keys as any, item.options as any);
      log(`Index ready: ${item.collection}.${item.options.name}`);
    } catch (error) {
      log(
        `COULD NOT create ${item.collection}.${item.options.name}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  // 5. Check the result
  const noOwner = await db
    .collection("businesses")
    .countDocuments({ owner: null });
  const noUser = await db
    .collection("subscriptions")
    .countDocuments({ userId: null });
  log(`\nCheck: businesses without an owner: ${noOwner} (junk orphans only)`);
  log(`Check: subscriptions without a user: ${noUser} (must be 0)`);
};

main()
  .catch((error) => {
    console.error(
      "Migration failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
