import mongoose from "mongoose";

// The active business belongs to the account, so every device must follow a switch.
// Sessions are stored as plain documents: { session: { userId, role, businessId, ... }, expires }

export const setBusinessOnAllSessions = async (
  userId: string,
  businessId: string,
): Promise<void> => {
  await mongoose.connection
    .collection("sessions")
    .updateMany(
      { "session.userId": userId },
      { $set: { "sessions.businessId": businessId } },
    );
};
