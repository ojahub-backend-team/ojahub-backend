import mongoose from "mongoose";
import LocationModel, { type LocationType } from "../models/location.model.js";
import ProductModel from "../models/product.model.js";
import StockLevelModel, {
  DEFAULT_GETTING_LOW_THRESHOLD,
  DEFAULT_LOW_STOCK_THRESHOLD,
  getStockStatus,
  type StockStatus,
} from "../models/stockLevel.model.js";
import StockTransferModel from "../models/stockTransfer.model.js";

type IdLike = { toString(): string };
type Failure = { success: false; status: number; message: string };

type StockRow = {
  locationId: IdLike;
  quantity: number;
  lowStockThreshold?: number;
  gettingLowThreshold?: number;
};

const lowOf = (row: StockRow): number =>
  row.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD;

const gettingLowOf = (row: StockRow): number =>
  row.gettingLowThreshold ?? DEFAULT_GETTING_LOW_THRESHOLD;

//One status for a product across its stock rows.
// The list query below applies exactly the same rule inside the database.
const overallStatus = (rows: StockRow[]): StockStatus => {
  const total = rows.reduce((sum, row) => sum + row.quantity, 0);

  if (total <= 0) return "out_of_stock";
  if (rows.some((row) => row.quantity <= lowOf(row))) return "low_stock";
  if (rows.some((row) => row.quantity <= gettingLowOf(row)))
    return "getting_low";
  return "in_stock";
};

const escapeRegex = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ------------------------------------------------------------------ */
/* One product at every location                                       */
/* ------------------------------------------------------------------ */

type LocationRecord = {
  _id: IdLike;
  name: string;
  type: LocationType;
  isDefault: boolean;
  isActive: boolean;
};

export type ProductStockLocation = {
  locationId: string;
  name: string;
  type: LocationType;
  isDefault: boolean;
  isActive: boolean;
  quantity: number;
  status: StockStatus;
  lowStockThreshold: number;
  gettingLowThreshold: number;
};

type ProductStockResult =
  | {
      success: true;
      data: {
        product: {
          _id: string;
          name: string;
          unit: string;
          imageUrl: string | null;
        };
        totalQuantity: number;
        status: StockStatus;
        locations: ProductStockLocation[];
      };
    }
  | Failure;

export const getProductStockService = async (
  businessId: string,
  productId: string,
): Promise<ProductStockResult> => {
  const bid = new mongoose.Types.ObjectId(businessId);
  const pid = new mongoose.Types.ObjectId(productId);

  // The product must belong to the active business and not be deleted
  const product = await ProductModel.findOne({
    _id: pid,
    businessId: bid,
    isActive: true,
  })
    .select("name unit image")
    .lean();

  if (!product) {
    return { success: false, status: 404, message: "Product not found" };
  }

  const [locations, rows] = await Promise.all([
    LocationModel.find({ businessId: bid })
      .sort({ isDefault: -1, name: 1 })
      .collation({ locale: "en", strength: 2 })
      .lean(),
    StockLevelModel.find({ businessId: bid, productId: pid }).lean(),
  ]);

  const stockRows = rows as StockRow[];
  const rowByLocation = new Map<string, StockRow>(
    stockRows.map((row) => [row.locationId.toString(), row]),
  );

  const items: ProductStockLocation[] = (locations as LocationRecord[])
    .map((location) => {
      const row = rowByLocation.get(location._id.toString());
      const quantity = row?.quantity ?? 0;
      const low = row ? lowOf(row) : DEFAULT_LOW_STOCK_THRESHOLD;
      const gettingLow = row
        ? gettingLowOf(row)
        : DEFAULT_GETTING_LOW_THRESHOLD;

      return {
        locationId: location._id.toString(),
        name: location.name,
        type: location.type,
        isDefault: location.isDefault,
        isActive: location.isActive,
        quantity,
        status: getStockStatus(quantity, low, gettingLow),
        lowStockThreshold: low,
        gettingLowThreshold: gettingLow,
      };
    })

    //An inactive location only shows while it still holds stock
    .filter((item) => item.isActive || item.quantity > 0);

  const productRecord = product as {
    _id: IdLike;
    name: string;
    unit: string;
    image?: { url?: string };
  };

  return {
    success: true,
    data: {
      product: {
        _id: productRecord._id.toString(),
        name: productRecord.name,
        unit: productRecord.unit,
        imageUrl: productRecord.image?.url ?? null,
      },
      totalQuantity: stockRows.reduce((sum, row) => sum + row.quantity, 0),
      status: overallStatus(stockRows),
      locations: items,
    },
  };
};

/* ------------------------------------------------------------------ */
/* The stock list                                                      */
/* ------------------------------------------------------------------ */

//Every active product of the business with its stock rows and the overall status,
// Worked out inside the database so that filtering and paigin stay correct.

const productStockStages = (
  bid: mongoose.Types.ObjectId,
  options: { search?: string; lid?: mongoose.Types.ObjectId },
): any[] => {
  const productMatch: Record<string, unknown> = {
    businessId: bid,
    isActive: true,
  };
  if (options.search) {
    productMatch.name = { $regex: escapeRegex(options.search), $options: "i" };
  }

  const rowMatch: Record<string, unknown> = { businessId: bid };
  if (options.lid) rowMatch.locationId = options.lid;

  return [
    { $match: productMatch },
    {
      $lookup: {
        from: StockLevelModel.collection.name,
        let: { pid: "$_id" },
        pipeline: [
          { $match: { ...rowMatch, $expr: { $eq: ["$productId", "$$pid"] } } },
        ],
        as: "rows",
      },
    },
    // With a location chosen, only products that have a stock row there are listed
    ...(options.lid ? [{ $match: { "rows.0": { $exists: true } } }] : []),
    {
      $addFields: {
        totalQuantity: { $sum: "$rows.quantity" },
        anyLow: {
          $anyElementTrue: {
            $map: {
              input: "$rows",
              as: "r",
              in: {
                $lte: [
                  "$$r.quantity",
                  {
                    $ifNull: [
                      "$$r.lowStockThreshold",
                      DEFAULT_LOW_STOCK_THRESHOLD,
                    ],
                  },
                ],
              },
            },
          },
        },
        anyGettingLow: {
          $anyElementTrue: {
            $map: {
              input: "$rows",
              as: "r",
              in: {
                $lte: [
                  "$$r.quantity",
                  {
                    $ifNull: [
                      "$$r.gettingLowThreshold",
                      DEFAULT_GETTING_LOW_THRESHOLD,
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    },
    {
      $addFields: {
        status: {
          $switch: {
            branches: [
              { case: { $lte: ["$totalQuantity", 0] }, then: "out_of_stock" },
              { case: "$anyLow", then: "low_stock" },
              { case: "$anyGettingLow", then: "getting_low" },
            ],
            default: "in_stock",
          },
        },
      },
    },
  ];
};

type ListQuery = {
  search?: string;
  locationId?: string;
  lowStock?: boolean;
  page: number;
  limit: number;
};

type ListedProduct = {
  _id: IdLike;
  name: string;
  unit: string;
  imageUrl: string | null;
  totalQuantity: number;
  status: StockStatus;
  rows: StockRow[];
};

type ListResult =
  | {
      success: true;
      data: {
        summary: {
          totalProducts: number;
          counts: Record<StockStatus, number>;
          unitsInTransit: number;
        };
        products: Array<{
          productId: string;
          name: string;
          unit: string;
          imageUrl: string | null;
          totalQuantity: number;
          status: StockStatus;
          locations: Array<{
            locationId: string;
            name: string | null;
            quantity: number;
            status: StockStatus;
            lowStockThreshold: number;
            gettingLowThreshold: number;
          }>;
        }>;
        pagination: {
          totalItems: number;
          currentPage: number;
          totalPage: number;
          pageSize: number;
        };
      };
    }
  | Failure;

export const listStockService = async (
  businessId: string,
  query: ListQuery,
): Promise<ListResult> => {
  const bid = new mongoose.Types.ObjectId(businessId);
  let lid: mongoose.Types.ObjectId | undefined;

  if (query.locationId) {
    lid = new mongoose.Types.ObjectId(query.locationId);

    // The location must belong to the active business
    const exists = await LocationModel.exists({ _id: lid, businessId: bid });
    if (!exists) {
      return { success: false, status: 404, message: "Location not found" };
    }
  }

  const stages = productStockStages(bid, { search: query.search, lid });
  if (query.lowStock) {
    stages.push({ $match: { status: { $in: ["out_of_stock", "low_stock"] } } });
  }

  const skip = (query.page - 1) * query.limit;

  const [pageResult, countRows, transitRows, locations] = await Promise.all([
    ProductModel.aggregate([
      ...stages,
      { $sort: { name: 1, _id: 1 } },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: query.limit },
            {
              $project: {
                name: 1,
                unit: 1,
                imageUrl: { $ifNull: ["$image.url", null] },
                totalQuantity: 1,
                status: 1,
                rows: 1,
              },
            },
          ],
          total: [{ $count: "count" }],
        },
      },
    ]).collation({ locale: "en", strength: 2 }),
    // The cards always cover every product of the business, whatever the filters say
    ProductModel.aggregate([
      ...productStockStages(bid, {}),
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    // "Stock on the move": units in transfers that are on the way
    StockTransferModel.aggregate([
      { $match: { businessId: bid, status: "in_transit" } },
      { $unwind: "$items" },
      { $group: { _id: null, units: { $sum: "$items.quantity" } } },
    ]),
    LocationModel.find({ businessId: bid }).select("name").lean(),
  ]);

  const facet = (pageResult[0] ?? {}) as {
    items?: ListedProduct[];
    total?: Array<{ count: number }>;
  };
  const totalItems = facet.total?.[0]?.count ?? 0;

  const namedByLocation = new Map<string, string>(
    (locations as Array<{ _id: IdLike; name: string }>).map((location) => [
      location._id.toString(),
      location.name,
    ]),
  );

  const products = (facet.items ?? []).map((item) => ({
    productId: item._id.toString(),
    name: item.name,
    unit: item.unit,
    imageUrl: item.imageUrl,
    totalQuantity: item.totalQuantity,
    status: item.status,
    locations: item.rows
      .map((row) => {
        const low = lowOf(row);
        const gettingLow = gettingLowOf(row);

        return {
          locationId: row.locationId.toString(),
          name: namedByLocation.get(row.locationId.toString()) ?? null,
          quantity: row.quantity,
          status: getStockStatus(row.quantity, low, gettingLow),
          lowStockThreshold: low,
          gettingLowThreshold: gettingLow,
        };
      })
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
  }));

  const counts: Record<StockStatus, number> = {
    out_of_stock: 0,
    low_stock: 0,
    getting_low: 0,
    in_stock: 0,
  };
  for (const row of countRows as Array<{ _id: StockStatus; count: number }>) {
    if (row._id in counts) counts[row._id] = row.count;
  }

  return {
    success: true,
    data: {
      summary: {
        totalProducts: Object.values(counts).reduce((sum, n) => sum + n, 0),
        counts,
        unitsInTransit:
          (transitRows as Array<{ units: number }>)[0]?.units ?? 0,
      },
      products,
      pagination: {
        totalItems,
        currentPage: query.page,
        totalPage: Math.ceil(totalItems / query.limit),
        pageSize: query.limit,
      },
    },
  };
};
