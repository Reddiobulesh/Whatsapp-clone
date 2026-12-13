import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createStatus,
  updateStatusPrivacy,
  viewStatus,
} from "../controllers/statusController.js";
import User from "../models/User.js";

const ownerId = "507f1f77bcf86cd799439011";
const contactId = "507f1f77bcf86cd799439012";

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

test("rejects an empty status before storage is used", async () => {
  const res = createResponse();
  await createStatus({ body: {}, user: { _id: ownerId } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Add status text/i);
});

test("rejects malformed status IDs before querying a status", async () => {
  const res = createResponse();
  await viewStatus({ params: { statusId: "not-an-id" }, user: { _id: ownerId } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Invalid status");
});

test("does not save privacy selections outside the current contacts", async () => {
  await withUserStubs(
    {
      updateOne: () => {
        throw new Error("Untrusted privacy selection must not be stored");
      },
    },
    async () => {
      const res = createResponse();
      await updateStatusPrivacy(
        {
          user: { _id: ownerId, contacts: [contactId] },
          body: { mode: "only", selectedContacts: ["507f1f77bcf86cd799439013"] },
        },
        res,
      );
      assert.equal(res.statusCode, 400);
      assert.match(res.body.message, /only include your contacts/i);
    },
  );
});

test("stores a valid status privacy selection", async () => {
  const originalUpdate = User.updateOne;
  User.updateOne = async (filter, update) => {
    assert.deepEqual(filter, { _id: ownerId });
    assert.deepEqual(update, {
      $set: { statusPrivacy: { mode: "only", selectedContacts: [contactId] } },
    });
    return { modifiedCount: 1 };
  };
  try {
    const res = createResponse();
    await updateStatusPrivacy(
      {
        user: { _id: ownerId, contacts: [contactId] },
        body: { mode: "only", selectedContacts: [contactId] },
      },
      res,
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.privacy, { mode: "only", selectedContacts: [contactId] });
  } finally {
    User.updateOne = originalUpdate;
  }
});
