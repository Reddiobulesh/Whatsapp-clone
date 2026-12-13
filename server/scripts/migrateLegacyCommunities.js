import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import Community from "../models/Community.js";
import CommunityMessage from "../models/CommunityMessage.js";
import GroupChat from "../models/GroupChat.js";
import GroupMessage from "../models/GroupMessage.js";

dotenv.config();

const isLegacyGroup = (group) =>
  group && typeof group === "object" && !Array.isArray(group) && Boolean(group.name);

const asIds = (values, fallback = []) => {
  const ids = Array.isArray(values) && values.length ? values : fallback;
  return [...new Set(ids.filter(Boolean).map((value) => String(value)))].map(
    (value) => new mongoose.Types.ObjectId(value),
  );
};

const migrateMessages = async (communityId, groupIds, dryRun) => {
  const legacyMessages = await CommunityMessage.collection
    .find({ community: communityId, group: { $in: groupIds } })
    .toArray();
  if (!legacyMessages.length || dryRun) return legacyMessages.length;

  await GroupMessage.collection.bulkWrite(
    legacyMessages.map((message) => ({
      updateOne: {
        filter: { _id: message._id },
        update: {
          $setOnInsert: {
            ...message,
            groupChat: message.group,
            readBy: message.readBy?.length ? message.readBy : [message.sender],
            pinned: message.pinned === true,
            pinnedBy: message.pinnedBy || null,
            pinnedAt: message.pinnedAt || null,
          },
        },
        upsert: true,
      },
    })),
  );
  // Messages have now been moved into the shared GroupMessage collection; do
  // not leave a duplicate copy in the retired community-message collection.
  await CommunityMessage.collection.deleteMany({
    _id: { $in: legacyMessages.map((message) => message._id) },
  });
  return legacyMessages.length;
};

const migrateCommunity = async (document, dryRun) => {
  const legacyGroups = (document.groups || []).filter(isLegacyGroup);
  if (!legacyGroups.length) return { migrated: false, groups: 0, messages: 0 };

  const owner = document.owner || document.createdBy;
  if (!owner) {
    console.warn(`Skipping community ${document._id}: it has no creator.`);
    return { migrated: false, groups: 0, messages: 0 };
  }
  const members = asIds(document.members, [owner]);
  if (!members.some((member) => String(member) === String(owner))) {
    members.unshift(new mongoose.Types.ObjectId(owner));
  }
  const groupIds = legacyGroups.map((group) => group._id);

  if (!dryRun) {
    for (const group of legacyGroups) {
      const groupMembers = asIds(group.members, members);
      const creator = group.createdBy || owner;
      if (!groupMembers.some((member) => String(member) === String(creator))) {
        groupMembers.unshift(new mongoose.Types.ObjectId(creator));
      }
      await GroupChat.collection.updateOne(
        { _id: group._id },
        {
          $setOnInsert: {
            _id: group._id,
            name: String(group.name).trim().slice(0, 80),
            description: "",
            profilePicture: "",
            settings: {
              allowMemberMessages: true,
              allowMemberInfoEdits: false,
              allowMemberInvites: false,
              approvalRequired: false,
            },
            createdBy: creator,
            admins: [creator],
            members: groupMembers,
            createdAt: group.createdAt || document.createdAt || new Date(),
            updatedAt: group.updatedAt || document.updatedAt || new Date(),
          },
        },
        { upsert: true },
      );
    }
  }

  const messages = await migrateMessages(document._id, groupIds, dryRun);
  if (!dryRun) {
    const announcement = new mongoose.Types.ObjectId();
    await GroupChat.collection.insertOne({
      _id: announcement,
      name: `${String(document.name).trim().slice(0, 62)} Announcements`,
      description: `Official updates from ${String(document.name).trim().slice(0, 80)}`,
      profilePicture: "",
      settings: {
        allowMemberMessages: false,
        allowMemberInfoEdits: false,
        allowMemberInvites: false,
        approvalRequired: false,
      },
      createdBy: owner,
      admins: [owner],
      members,
      createdAt: document.createdAt || new Date(),
      updatedAt: document.updatedAt || new Date(),
    });
    await Community.collection.updateOne(
      { _id: document._id },
      {
        $set: {
          owner,
          createdBy: owner,
          admins: [owner],
          members,
          groups: groupIds,
          pinnedGroups: [],
          announcementGroup: announcement,
          communityImage: document.communityImage || "",
          category: document.category || "General",
          privacy: document.privacy || "private",
          settings: {
            announcementEnabled: true,
            joinApprovalRequired: false,
            allowMemberInvites: false,
            allowMemberReactions: true,
            allowAdminsToManageSettings: true,
          },
          lastActivityAt: document.updatedAt || document.createdAt || new Date(),
        },
      },
    );
  }
  return { migrated: true, groups: legacyGroups.length, messages };
};

const run = async () => {
  const dryRun = process.env.DRY_RUN === "1";
  await connectDB();
  const documents = await Community.collection.find({}).toArray();
  let migrated = 0;
  let groups = 0;
  let messages = 0;
  for (const document of documents) {
    const result = await migrateCommunity(document, dryRun);
    if (!result.migrated) continue;
    migrated += 1;
    groups += result.groups;
    messages += result.messages;
  }
  console.log(`${dryRun ? "Dry run: would migrate" : "Migrated"} ${migrated} communities, ${groups} groups, and ${messages} messages.`);
  await mongoose.disconnect();
};

run().catch(async (error) => {
  console.error("Community migration failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
