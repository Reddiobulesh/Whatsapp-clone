const userFields = "name email phoneNumber bio profilePicture isOnline";

export function populateMessage(query, type) {
  let populated = query
    .populate("sender", userFields)
    .populate({
      path: "replyTo",
      select: "text attachment deletedForEveryone sender",
      populate: { path: "sender", select: "name" },
    })
    .populate("forwardedFrom", "name");

  if (type === "direct") {
    populated = populated.populate("recipient", userFields);
  }

  return populated.populate("reactions.user", "name");
}

export function messagePayload(message, type) {
  const payload = message.toObject();
  payload.type = type;
  if (payload.attachment?.fileId) {
    const { fileId, ...attachment } = payload.attachment;
    payload.attachment = {
      ...attachment,
      url: `/api/messages/${type}/${payload._id}/media`,
    };
  }
  if (payload.replyTo?.attachment?.fileId) {
    const { fileId, ...attachment } = payload.replyTo.attachment;
    payload.replyTo.attachment = attachment;
  }
  return payload;
}
