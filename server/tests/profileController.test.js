import assert from "node:assert/strict";
import { test } from "node:test";
import { updateProfile } from "../controllers/profileController.js";
import User from "../models/User.js";

const userId = "507f1f77bcf86cd799439011";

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

test("updates name, phone, bio, and photo without changing the login email", async () => {
  const savedUser = {
    _id: userId,
    name: "Riley Person",
    email: "riley@example.com",
    phoneNumber: "+12025550182",
    bio: "Hello there",
    profilePicture: "",
    isOnline: false,
  };

  await withUserStubs(
    {
      findByIdAndUpdate: (id, update, options) => {
        assert.equal(id, userId);
        assert.deepEqual(update, {
          $set: {
            name: "Riley Person",
            phoneNumber: "+12025550182",
            bio: "Hello there",
            profilePicture: "",
          },
        });
        assert.deepEqual(options, { new: true, runValidators: true });
        return { select: async () => savedUser };
      },
    },
    async () => {
      const res = createResponse();
      await updateProfile(
        {
          user: { _id: userId },
          body: {
            name: " Riley Person ",
            phoneNumber: "+1 (202) 555-0182",
            bio: "Hello there",
            profilePicture: "",
          },
        },
        res,
      );

      assert.equal(res.body.user.email, "riley@example.com");
      assert.equal(res.body.user.phoneNumber, "+12025550182");
      assert.equal(res.body.user.profilePicture, "");
    },
  );
});

test("accepts a supported JPEG data URI for a profile photo", async () => {
  const picture = "data:image/jpeg;base64,/9j/";
  await withUserStubs(
    {
      findByIdAndUpdate: () => ({
        select: async () => ({
          _id: userId,
          name: "Riley",
          email: "riley@example.com",
          phoneNumber: "",
          bio: "",
          profilePicture: picture,
          isOnline: false,
        }),
      }),
    },
    async () => {
      const res = createResponse();
      await updateProfile(
        {
          user: { _id: userId },
          body: { profilePicture: picture },
        },
        res,
      );
      assert.equal(res.body.user.profilePicture, picture);
    },
  );
});

test("rejects unverified email changes and invalid profile values", async () => {
  await withUserStubs(
    {
      findByIdAndUpdate: () => {
        throw new Error("Invalid profile data must not reach the database");
      },
    },
    async () => {
      const emailResponse = createResponse();
      await updateProfile(
        { user: { _id: userId }, body: { email: "new@example.com" } },
        emailResponse,
      );
      assert.equal(emailResponse.statusCode, 400);

      const bioResponse = createResponse();
      await updateProfile(
        { user: { _id: userId }, body: { bio: "x".repeat(161) } },
        bioResponse,
      );
      assert.equal(bioResponse.statusCode, 400);

      const pictureResponse = createResponse();
      await updateProfile(
        {
          user: { _id: userId },
          body: { profilePicture: "data:image/jpeg;base64,ZmFrZQ==" },
        },
        pictureResponse,
      );
      assert.equal(pictureResponse.statusCode, 400);
    },
  );
});
