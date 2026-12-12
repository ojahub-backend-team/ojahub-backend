import mongoose from "mongoose";
import LocationModel from "../models/location.model.js";
import ProductModel from "../models/product.model.js";
import StockTransferModel, {
  IStockTransfer,
  STOCK_TRANSFER_STATUSES,
  type IStockTransferItem,
} from "../models/stockTransfer.model.js";
import UserModel from "../models/user.model.js";

export type TransferStatus = (typeof STOCK_TRANSFER_STATUSES)[number];

const STATUS_LABELS: Record<TransferStatus, string> = {
  requested: "Pending",
  in_transit: "In transit",
  received: "Received",
  cancelled: "Cancelled",
};

type IdLike = { toString(): string };

type TransferRecord = {
  _id: IdLike;
  reference?: string;
  status: TransferStatus;
  sourceLocationId: IdLike;
  destinationLocationId: IdLike;
  items: IStockTransferItem[];
  requestedBy: IdLike;
  dispatchedBy: IdLike;
  receivedBy: IdLike;
  cancelledBy: IdLike;
  dispatchedAt: Date;
  receivedAt: Date;
  cancelledAt: Date;
  notes?: string;
  createdAt: Date;
};

type Named = { _id: string; name: string | null };

const unique = (ids: Array<IdLike | undefined>): string[] => [
  ...new Set(
    ids.filter((id): id is IdLike => Boolean(id)).map((id) => id.toString()),
  ),
];

const locationNames = async (
  businessId: mongoose.Types.ObjectId,
  ids: string[],
): Promise<Map<string, string>> => {
  if (ids.length === 0) return new Map();

  const rows: Array<{ _id: IdLike; name: string }> = await LocationModel.find({
    _id: { $in: ids },
    businessId,
  })
    .select("name")
    .lean();

  return new Map(
    rows.map((row) => [row._id.toString(), row.name] as [string, string]),
  );
};

const userNames = async (ids: string[]): Promise<Map<string, string>> => {
  if (ids.length === 0) return new Map();

  const rows: Array<{ _id: IdLike; name: string }> = await UserModel.find({
    _id: { $in: ids },
  })
    .select("name")
    .lean();

  return new Map(
    rows.map((row) => [row._id.toString(), row.name] as [string, string]),
  );
};

const named = (
  id: IdLike | undefined,
  names: Map<string, string>,
): Named | null =>
  id ? { _id: id.toString(), name: names.get(id.toString()) ?? null } : null;

const totalUnits = (items: IStockTransferItem[]): number =>
  items.reduce((sum, item) => sum + item.quantity, 0);

const toSummary = (
  transfer: TransferRecord,
  locations: Map<string, string>,
) => ({
  _id: transfer._id.toString(),
  reference: transfer.reference ?? null, // older transfer have none
  status: transfer.status,
  statusLabel: STATUS_LABELS[transfer.status],
  source: named(transfer.sourceLocationId, locations),
  destination: named(transfer.destinationLocationId, locations),
  itemsCount: transfer.items.length,
  totalUnits: totalUnits(transfer.items),
  notes: transfer.notes ?? null,
  createdAt: transfer.createdAt,
  dispatchedAt: transfer.dispatchedAt ?? null,
  receivedAt: transfer.receivedAt ?? null,
  cancelledAt: transfer.cancelledAt ?? null,
});

export const listStockTransfersService = async (
  businessId: string,
  query: { status?: TransferStatus; page: number; limit: number },
) => {
  const bid = new mongoose.Types.ObjectId(businessId);
  const filter: Record<string, unknown> = { businessId: bid };
  if (query.status) filter.status = query.status;

  const skip = (query.page - 1) * query.limit;

  const [transfers, totalItems, countRows] = await Promise.all([
    StockTransferModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    StockTransferModel.countDocuments(filter),
    // The board's column totals always cover every status, whatever the filter says
    StockTransferModel.aggregate([
      { $match: { businessId: bid } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts: Record<TransferStatus, number> = {
    requested: 0,
    in_transit: 0,
    received: 0,
    cancelled: 0,
  };
  for (const row of countRows as Array<{
    _id: TransferStatus;
    count: number;
  }>) {
    if (row._id in counts) counts[row._id] = row.count;
  }

  const records = transfers as TransferRecord[];
  const locations = await locationNames(
    bid,
    unique(
      records.flatMap((record) => [
        record.sourceLocationId,
        record.destinationLocationId,
      ]),
    ),
  );

  return {
    counts,
    transfers: records.map((record) => toSummary(record, locations)),
    pagination: {
      totalItems,
      currentPage: query.page,
      totalPages: Math.ceil(totalItems / query.limit),
      pageSize: query.limit,
    },
  };
};

type DetailResult =
  | { success: true; data: { transfer: Record<string, unknown> } }
  | { success: false; status: number; message: string };

export const getStockTransferDetailService = async (
  businessId: string,
  transferId: string,
): Promise<DetailResult> => {
  const bid = new mongoose.Types.ObjectId(businessId);

  // Only a transfer of the active business can be found
  const transfer = (await StockTransferModel.findOne({
    _id: transferId,
    businessId: bid,
  }).lean()) as TransferRecord | null;

  if (!transfer) {
    return {
      success: false,
      status: 404,
      message: "Stock transfer not found.",
    };
  }

  const [locations, products, users] = await Promise.all([
    locationNames(
      bid,
      unique([transfer.sourceLocationId, transfer.destinationLocationId]),
    ),
    ProductModel.find({
      _id: { $in: unique(transfer.items.map((item) => item.productId)) },
    })
      .select("name unit image")
      .lean(),
    userNames(
      unique([
        transfer.requestedBy,
        transfer.dispatchedBy,
        transfer.receivedBy,
        transfer.cancelledBy,
      ]),
    ),
  ]);

  const productById = new Map<
    string,
    { name: string; unit: string; image?: { url?: string } }
  >(
    (
      products as Array<{
        _id: IdLike;
        name: string;
        unit: string;
        image?: { url?: string };
      }>
    ).map((product) => [product._id.toString(), product]),
  );

  // Deleted products stay visible here: a transfer is history
  const items = transfer.items.map((item) => {
    const product = productById.get(item.productId.toString());

    return {
      productId: item.productId.toString(),
      name: product?.name ?? null,
      unit: product?.unit ?? null,
      imageUrl: product?.image?.url ?? null,
      quantity: item.quantity,
    };
  });

  return {
    success: true,
    data: {
      transfer: {
        ...toSummary(transfer, locations),
        items,
        requestedBy: named(transfer.requestedBy, users),
        progress: [
          {
            key: "requested",
            label: "Requested",
            done: true,
            at: transfer.createdAt,
            by: named(transfer.requestedBy, users),
          },
          {
            key: "on_the_way",
            label: "On the way",
            done: Boolean(transfer.dispatchedAt),
            at: transfer.dispatchedAt ?? null,
            by: named(transfer.dispatchedBy, users),
          },
          {
            key: "received",
            label: "Received",
            done: Boolean(transfer.receivedAt),
            at: transfer.receivedAt ?? null,
            by: named(transfer.receivedBy, users),
          },
        ],
        cancelled:
          transfer.status === "cancelled"
            ? {
                at: transfer.cancelledAt ?? null,
                by: named(transfer.cancelledBy, users),
              }
            : null,
        // Which buttons make sense right now
        actions: {
          canDispatch: transfer.status === "requested",
          canCancel: transfer.status === "requested",
          canReceive: transfer.status === "in_transit",
        },
      },
    },
  };
};
