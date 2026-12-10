import mongoose, { type ClientSession, Schema } from "mongoose";

interface ICounter {
  _id: string;
  seq: number;
}

const CounterSchema = new Schema<ICounter>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false },
);

const CounterModel =
  mongoose.models.Counter || mongoose.model<ICounter>("Counter", CounterSchema);

// One atomic increment: two requests at the same moment can never get the same number
export const nextSequence = async (
  key: string,
  session?: ClientSession,
): Promise<number> => {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session },
  );
  if (!counter) throw new Error("Could not generate a sequence number.");
  return counter.seq;
};

export default CounterModel;
