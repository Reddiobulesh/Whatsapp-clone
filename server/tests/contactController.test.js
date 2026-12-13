import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addContact,
  getContacts,
  removeContact,
} from "../controllers/contactController.js";
import User from "../models/User.js";

const ownerId = "507f1f77bcf86cd799439011";
const contactId = "507f1f77bcf86cd799439012";
const contact = {
  _id: contactId,
  name: "Riley User",
  email: "riley@example.com",
  profilePicture: "",
  isOnline: false,
};

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function withUserStubs(stubs, run) {
  const originals = Object.fromEntries(
    Object.keys(stubs).map((method) => [method, User[method]]),
  );
  Object.assign(User, stubs);
  try {
    await run();
  } finally {
    Object.assign(User, originals);
  }
}

test("lists saved contacts as public user summaries", async () => {
  await withUserStubs(
    {
      findById: () => ({ select: async () => ({ contacts: [contactId] }) }),
      find: (filter) => {
        assert.deepEqual(filter, { _id: { $in: [contactId] } });
        return {
          select() {
            return this;
          },
          sort: async () => [contact],
        };
      },
    },
    async () => {
      const res = createResponse();
      await getContacts({ user: { _id: ownerId } }, res);

      assert.deepEqual(res.body.contacts, [
        {
          id: contactId,
          name: contact.name,
          email: contact.email,
          profilePicture: contact.profilePicture,
          isOnline: contact.isOnline,
        },
      ]);
    },
  );
});

test("adds a registered user once and returns the saved contact", async () => {
  await withUserStubs(
    {
      findById: () => ({
        select: async () => contact,
      }),
      updateOne: async (filter, update) => {
        assert.deepEqual(filter, { _id: ownerId });
        assert.deepEqual(update, { $addToSet: { contacts: contactId } });
        return { modifiedCount: 1 };
      },
    },
    async () => {
      const res = createResponse();
      await addContact({ body: { userId: contactId }, user: { _id: ownerId } }, res);

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.contact.id, contactId);
    },
  );
});

test("rejects invalid IDs and self-adds before querying users", async () => {
  await withUserStubs(
    {
      findById: () => {
        throw new Error("Should not query invalid or self IDs");
      },
    },
    async () => {
      const invalidResponse = createResponse();
      await addContact(
        { body: { userId: "not-an-id" }, user: { _id: ownerId } },
        invalidResponse,
      );
      assert.equal(invalidResponse.statusCode, 400);

      const selfResponse = createResponse();
      await addContact(
        { body: { userId: ownerId }, user: { _id: ownerId } },
        selfResponse,
      );
      assert.equal(selfResponse.statusCode, 400);
    },
  );
});

test("removes a saved contact and reports missing contacts", async () => {
  let matchedCount = 1;
  await withUserStubs(
    {
      updateOne: async (filter, update) => {
        assert.deepEqual(filter, { _id: ownerId, contacts: contactId });
        assert.deepEqual(update, { $pull: { contacts: contactId } });
        return { matchedCount };
      },
    },
    async () => {
      const removedResponse = createResponse();
      await removeContact(
        { params: { userId: contactId }, user: { _id: ownerId } },
        removedResponse,
      );
      assert.equal(removedResponse.statusCode, 200);
      assert.equal(removedResponse.body.message, "Contact removed.");

      matchedCount = 0;
      const missingResponse = createResponse();
      await removeContact(
        { params: { userId: contactId }, user: { _id: ownerId } },
        missingResponse,
      );
      assert.equal(missingResponse.statusCode, 404);
    },
  );
});
