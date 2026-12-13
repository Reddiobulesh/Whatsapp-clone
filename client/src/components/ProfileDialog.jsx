import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api";

const MAX_PROFILE_PICTURE_LENGTH = 250_000;

function resizeProfilePhoto(file) {
  return new Promise((resolve, reject) => {
    const imageUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(imageUrl);
      const scale = Math.min(
        1,
        512 / Math.max(image.naturalWidth, image.naturalHeight),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Your browser could not process this photo."));
        return;
      }

      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      let quality = 0.86;
      let result = canvas.toDataURL("image/jpeg", quality);
      while (result.length > MAX_PROFILE_PICTURE_LENGTH && quality > 0.46) {
        quality -= 0.08;
        result = canvas.toDataURL("image/jpeg", quality);
      }
      if (result.length > MAX_PROFILE_PICTURE_LENGTH) {
        reject(new Error("This photo could not be reduced enough. Choose another."));
        return;
      }
      resolve(result);
    };

    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error("Could not read this photo. Choose another image."));
    };
    image.src = imageUrl;
  });
}

function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";
}

export default function ProfileDialog({ user, token, onClose, onUpdated }) {
  const [name, setName] = useState(user.name || "");
  const [phoneNumber, setPhoneNumber] = useState(user.phoneNumber || "");
  const [bio, setBio] = useState(user.bio || "");
  const [profilePicture, setProfilePicture] = useState(
    user.profilePicture || "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPhoto, setShowPhoto] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      if (showPhoto) {
        setShowPhoto(false);
      } else {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, showPhoto]);

  async function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setError("Choose a JPG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Choose an image smaller than 10 MB.");
      return;
    }

    setError("");
    try {
      setProfilePicture(await resizeProfilePhoto(file));
    } catch (photoError) {
      setError(photoError.message);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError("");
    try {
      const data = await apiRequest("/api/profile", {
        token,
        method: "PUT",
        body: JSON.stringify({ name, phoneNumber, bio, profilePicture }),
      });
      onUpdated(data.user);
      onClose();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        className="profile-dialog-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <section
          className="profile-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-dialog-title"
        >
          <button
            type="button"
            className="profile-dialog-close"
            onClick={onClose}
            aria-label="Close profile"
          >
            ×
          </button>
          <header className="profile-dialog-heading">
            <p>YOUR ACCOUNT</p>
            <h2 id="profile-dialog-title">Profile</h2>
          </header>

          <div className="profile-photo-section">
            <button
              type="button"
              className="profile-photo-preview"
              onClick={() => profilePicture && setShowPhoto(true)}
              disabled={!profilePicture}
              aria-label={profilePicture ? "View profile photo" : "No profile photo"}
              title={profilePicture ? "View photo" : "No profile photo"}
            >
              {profilePicture ? (
                <img src={profilePicture} alt={`${name}'s profile`} />
              ) : (
                initials(name)
              )}
            </button>
            <div className="profile-photo-actions">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                Choose photo
              </button>
              <button
                type="button"
                className="profile-photo-remove"
                onClick={() => setProfilePicture("")}
                disabled={busy || !profilePicture}
              >
                Remove photo
              </button>
              <input
                ref={fileInputRef}
                className="profile-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handlePhotoChange}
                aria-label="Choose a profile photo"
              />
            </div>
            <span className="profile-photo-hint">
              Select the photo to view it. Images are resized before saving.
            </span>
          </div>

          <form className="profile-form" onSubmit={saveProfile}>
            <label>
              <span>Name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                autoComplete="name"
                required
              />
            </label>
            <label>
              <span>Email</span>
              <input type="email" value={user.email || ""} readOnly />
              <small>Email is your sign-in address and cannot be changed here.</small>
            </label>
            <label>
              <span>Phone number</span>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                maxLength={30}
                autoComplete="tel"
                placeholder="Add a phone number"
              />
            </label>
            <label>
              <span>About</span>
              <textarea
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={160}
                rows={3}
                placeholder="Tell people a little about yourself"
              />
              <small className="profile-bio-count">{bio.length}/160</small>
            </label>

            {error && <p className="profile-feedback profile-error" role="alert">{error}</p>}

            <footer className="profile-form-actions">
              <button
                type="button"
                className="profile-cancel-button"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
              <button type="submit" className="profile-save-button" disabled={busy}>
                {busy ? "Saving…" : "Save profile"}
              </button>
            </footer>
          </form>
        </section>
      </div>

      {showPhoto && (
        <div
          className="profile-photo-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowPhoto(false);
          }}
        >
          <section
            className="profile-photo-viewer"
            role="dialog"
            aria-modal="true"
            aria-label={`${name}'s profile photo`}
          >
            <button
              type="button"
              onClick={() => setShowPhoto(false)}
              aria-label="Close photo"
            >
              ×
            </button>
            <img src={profilePicture} alt={`${name}'s profile`} />
          </section>
        </div>
      )}
    </>
  );
}
