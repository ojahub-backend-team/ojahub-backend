import mongoose from "mongoose";
import LocationModel, { type LocationType } from "../models/location.model.js";
import StockLevelModel, {
  DEFAULT_GETTING_LOW_THRESHOLD,
  DEFAULT_LOW_STOCK_THRESHOLD,
  getStockStatus,
  type StockStatus,
} from "../models/stockLevel.model.js";

export type LocationStockSummary = {
  productCount: number; // products with stock left here
  totalUnits: number;
  lowStockCount: number; // rows at or below their low-stock threshold (out of stock included)
};

const EMPTY_SUMMARY: LocationStockSummary = {
  productCount: 0,
  totalUnits: 0,
  lowStockCount: 0,
};

export type LocationDto = {
  _id: string;
  name: string;
  type: LocationType;
  address: string;
  isDefault: boolean;
  isActive: boolean;
  stock: LocationStockSummary;
};

type LocationLike = {
  _id: { toString(): string };
  name: string;
  type: LocationType;
  address: string;
  isDefault: boolean;
  isActive: boolean;
};

const toDto = (
  location: LocationLike,
  stock: LocationStockSummary,
): LocationDto => ({
  _id: location._id.toString(),
  name: location.name,
  type: location.type,
  address: location.address,
  isDefault: location.isDefault,
  isActive: location.isActive,
  stock,
});

// Stock rows of products that still exist (soft-deleted products are left out),
// with the product attached. Aggregations do not cast strings, so IDs must be ObjectIds.
const stockWithActiveProduct = (match: Record<string, unknown>): any[] => [
  { $match: match },
  {
    $lookup: {
      from: "products",
      localField: "productId",
      foreignField: "_id",
      as: "product",
    },
  },
  { $unwind: "$product" },
  {
    $match: {
      "product.isActive": true,
      $expr: { $eq: ["$product.businessId", "$businessId"] },
    },
  },
];

type SummaryRow = {
  _id: { toString(): string };
  productCount: number;
  totalUnits: number;
  lowStockCount: number;
};

const summarise = async (
  businessId: mongoose.Types.ObjectId,
  locationId?: mongoose.Types.ObjectId,
): Promise<Map<string, LocationStockSummary>> => {
  const match: Record<string, unknown> = { businessId };
  if (locationId) match.locationId = locationId;

  const rows: SummaryRow[] = await StockLevelModel.aggregate([
    ...stockWithActiveProduct(match),
    {
      $group: {
        _id: "$locationId",
        productCount: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, 1, 0] } },
        totalUnits: { $sum: "$quantity" },
        lowStockCount: {
          $sum: {
            $cond: [
              {
                $lte: [
                  "$quantity",
                  {
                    $ifNull: [
                      "$lowStockThreshold",
                      DEFAULT_LOW_STOCK_THRESHOLD,
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  return new Map(
    rows.map((row) => [
      row._id.toString(),
      {
        productCount: row.productCount,
        totalUnits: row.totalUnits,
        lowStockCount: row.lowStockCount,
      },
    ]),
  );
};

export const listLocationsService = async (
  businessId: string,
  filters: { type?: LocationType; isActive?: boolean },
): Promise<LocationDto[]> => {
  const bid = new mongoose.Types.ObjectId(businessId);
  const query: Record<string, unknown> = { businessId: bid };
  if (filters.type) query.type = filters.type;
  if (filters.isActive !== undefined) query.isActive = filters.isActive;

  const [locations, summaries] = await Promise.all([
    LocationModel.find(query)
      .sort({ isDefault: -1, name: 1 })
      .collation({ locale: "en", strength: 2 }),
    summarise(bid),
  ]);

  return locations.map((location: LocationLike) =>
    toDto(location, summaries.get(location._id.toString()) ?? EMPTY_SUMMARY),
  );
};

export type LocationStockItem = {
  productId: string;
  name: string;
  unit: string;
  imageUrl: string | null;
  quantity: number;
  lowStockThreshold: number;
  gettingLowThreshold: number;
  status: StockStatus;
};

type StockRow = {
  productId: { toString(): string };
  quantity: number;
  lowStockThreshold?: number;
  gettingLowThreshold?: number;
  name: string;
  unit: string;
  imageUrl: string | null;
};

type DetailResult =
  | {
      success: true;
      data: {
        location: LocationDto;
        items: LocationStockItem[];
        pagination: {
          totalItems: number;
          currentPage: number;
          totalPages: number;
          pageSize: number;
        };
      };
    }
  | { success: false; status: number; message: string };

export const getLocationDetailService = async (
  businessId: string,
  locationId: string,
  paging: { page: number; limit: number },
): Promise<DetailResult> => {
  const bid = new mongoose.Types.ObjectId(businessId);
  const lid = new mongoose.Types.ObjectId(locationId);

  // The location must belong to the active business
  const location = await LocationModel.findOne({ _id: lid, businessId: bid });

  if (!location) {
    return { success: false, status: 404, message: "Location not found" };
  }

  const skip = (paging.page - 1) * paging.limit;

  const [summaries, pageResult] = await Promise.all([
    summarise(bid, lid),
    StockLevelModel.aggregate([
      ...stockWithActiveProduct({ businessId: bid, locationId: lid }),
      { $sort: { "product.name": 1 } },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: paging.limit },
            {
              $project: {
                _id: 0,
                productId: 1,
                quantity: 1,
                lowStockThreshold: 1,
                gettingLowThreshold: 1,
                name: "$product.name",
                unit: "$product.unit",
                imageUrl: { $ifNull: ["$product.image.url", null] },
              },
            },
          ],
          total: [{ $count: "count" }],
        },
      },
    ]).collation({ locale: "en", strength: 2 }),
  ]);

  const facet = (pageResult[0] ?? {}) as {
    items?: StockRow[];
    total?: Array<{ count: number }>;
  };
  const totalItems = facet.total?.[0]?.count ?? 0;

  const items: LocationStockItem[] = (facet.items ?? []).map((row) => {
    const low = row.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD;
    const gettingLow = row.gettingLowThreshold ?? DEFAULT_GETTING_LOW_THRESHOLD;

    return {
      productId: row.productId.toString(),
      name: row.name,
      unit: row.unit,
      imageUrl: row.imageUrl,
      quantity: row.quantity,
      lowStockThreshold: low,
      gettingLowThreshold: gettingLow,
      status: getStockStatus(row.quantity, low, gettingLow),
    };
  });

  return {
    success: true,
    data: {
      location: toDto(location, summaries.get(lid.toString()) ?? EMPTY_SUMMARY),
      items,
      pagination: {
        totalItems,
        currentPage: paging.page,
        totalPages: Math.ceil(totalItems / paging.limit),
        pageSize: paging.limit,
      },
    },
  };
};
