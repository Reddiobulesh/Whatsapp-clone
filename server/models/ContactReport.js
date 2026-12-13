import mongoose from "mongoose";

const contactReportSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  reportedUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  reason: { type: String, required: true, enum: ["spam", "harassment", "inappropriate", "other"] },
  status: { type: String, enum: ["open", "reviewed", "dismissed"], default: "open" },
}, { timestamps: true });

const ContactReport = mongoose.models.ContactReport || mongoose.model("ContactReport", contactReportSchema);
export default ContactReport;
