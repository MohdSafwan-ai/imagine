"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import {
  Camera,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
} from "lucide-react";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  signInWithProfile,
  signOutIdentity,
  subscribeTabIdentity,
  updateTabIdentityAvatar,
  type LocalIdentity,
} from "@/lib/identity";
import {
  clearProfileAvatarOnServer,
  rotateFriendCodeOnServer,
  saveProfileDetailsOnServer,
  signOutOnServer,
  uploadProfileAvatarOnServer,
} from "@/lib/profiles";
import { usePwaStatus } from "@/lib/pwa";
import { showToast } from "@/lib/toast";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { AppFullscreenPrompt } from "@/components/pwa/AppFullscreenPrompt";

interface SettingsViewProps {
  onOpenAuthModal: (mode?: "switch" | "edit") => void;
}

export function SettingsView({ onOpenAuthModal }: SettingsViewProps) {
  const pwa = usePwaStatus();
  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  const isSignedIn =
    identity.isSignedIn &&
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState("");
  const [settingsError, setSettingsError] = useState("");

  const [copiedId, setCopiedId] = useState(false);
  const [rotatingId, setRotatingId] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [fullscreenPromptOpen, setFullscreenPromptOpen] = useState(false);

  const handleAvatarFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !isSignedIn) return;

    setSettingsError("");
    setAvatarNotice("");
    setUploadingAvatar(true);

    const result = await uploadProfileAvatarOnServer({ file });
    setUploadingAvatar(false);

    if (result.error || !result.avatarUrl) {
      setSettingsError(result.error || "Could not upload profile picture.");
      return;
    }

    if (result.profile && result.profile.id.startsWith("acct_")) {
      signInWithProfile(result.profile);
    } else {
      updateTabIdentityAvatar(result.avatarUrl);
    }
    setAvatarNotice("Profile photo updated");
    showToast("Profile photo updated", "success");
  };

  const handleRemoveAvatar = async () => {
    if (!isSignedIn || !identity.avatarUrl) return;
    setSettingsError("");
    setAvatarNotice("");
    setRemovingAvatar(true);

    const result = await clearProfileAvatarOnServer();
    setRemovingAvatar(false);

    if (result.error) {
      setSettingsError(result.error);
      return;
    }

    if (result.profile && result.profile.id.startsWith("acct_")) {
      signInWithProfile(result.profile);
    } else {
      updateTabIdentityAvatar("");
    }
    setAvatarNotice("Profile photo removed");
    showToast("Profile photo removed", "info");
  };

  const friendCode = identity.friendCode?.trim() || "";

  const handleCopyFriendCode = async () => {
    if (!friendCode) return;
    try {
      await navigator.clipboard.writeText(friendCode);
      setCopiedId(true);
      showToast("Imaginé ID copied", "success");
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      try {
        const helper = document.createElement("textarea");
        helper.value = friendCode;
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        document.body.removeChild(helper);
        setCopiedId(true);
        showToast("Imaginé ID copied", "success");
        window.setTimeout(() => setCopiedId(false), 2000);
      } catch {
        showToast("Copy failed — select the ID manually", "warning");
      }
    }
  };

  const handleRotateFriendCode = async () => {
    if (!isSignedIn || rotatingId) return;
    setSettingsError("");
    setRotatingId(true);
    const result = await rotateFriendCodeOnServer();
    setRotatingId(false);

    if (result.error || !result.profile) {
      setSettingsError(result.error || "Could not rotate Imaginé ID.");
      return;
    }

    showToast("New Imaginé ID generated", "success");
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutOnServer();
    } finally {
      signOutIdentity();
      setSigningOut(false);
      showToast("Signed out", "info");
    }
  };

  return (
    <section
      aria-labelledby="settings-heading"
      className="relative w-full max-w-full overflow-x-clip px-4 pb-8 pt-5 sm:px-5 sm:pt-8 lg:px-6"
    >
      <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5 animate-fade-up">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#38BDF8]">
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            Account &amp; Preferences
          </p>
          <h1
            id="settings-heading"
            className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Settings
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA] sm:text-sm">
            Manage your profile photo, display details, unique Imaginé ID, and fullscreen app experience.
          </p>
        </div>

        {!isSignedIn ? (
          <article className="liquid-glass rounded-[28px] border border-white/[0.14] p-6 text-center sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#38BDF8] shadow-[0_0_24px_rgba(56,189,248,0.16)]">
              <User className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-white">
              Sign in to Imaginé
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#A1A1AA] sm:text-sm">
              Sign in or create an account to upload your profile photo (DP), save your bio, host private watch rooms, and get your unique Imaginé ID for the Android app.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => onOpenAuthModal("switch")}
                className="liquid-btn-primary liquid-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-7 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Sign In / Create Account
              </button>
            </div>
          </article>
        ) : (
          <>
            {settingsError && (
              <p
                role="alert"
                className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
              >
                {settingsError}
              </p>
            )}

            {/* Profile Photo (DP) Card */}
            <article className="liquid-glass rounded-[26px] border border-white/[0.14] p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="relative shrink-0">
                    <UserAvatar
                      avatarUrl={identity.avatarUrl}
                      initials={identity.initials}
                      avatarColor={identity.avatarColor}
                      alt={`${identity.name} profile picture`}
                      className="h-16 w-16 text-base ring-2 ring-[#38BDF8]/35"
                    />
                    {(uploadingAvatar || removingAvatar) && (
                      <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/65">
                        <Loader2
                          className="h-5 w-5 animate-spin text-[#38BDF8]"
                          aria-hidden="true"
                        />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-white">
                      {identity.name}
                    </p>
                    {identity.email && (
                      <p className="truncate text-xs text-[#A1A1AA]">
                        {identity.email}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] font-medium text-[#38BDF8]">
                      {avatarNotice ||
                        (identity.avatarUrl
                          ? "Profile photo active"
                          : "No photo set — showing initials")}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Choose profile picture from gallery"
                    onChange={handleAvatarFileChange}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar || removingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="liquid-btn-primary liquid-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Change Photo (DP)
                  </button>

                  {identity.avatarUrl && (
                    <button
                      type="button"
                      disabled={uploadingAvatar || removingAvatar}
                      onClick={() => void handleRemoveAvatar()}
                      className="liquid-glass-pill liquid-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border-rose-500/25 px-3.5 text-xs font-semibold text-rose-200 hover:border-rose-400/45 hover:bg-rose-500/15 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/45"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </article>

            {/* Unique Sign-In ID Card */}
            <article className="liquid-glass rounded-[26px] border border-[#38BDF8]/25 p-5 shadow-[0_14px_40px_rgba(0,0,0,0.45),0_0_28px_rgba(56,189,248,0.08)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="liquid-glass-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-[#38BDF8]">
                    <KeyRound className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white sm:text-base">
                      Unique Sign-In ID
                    </h2>
                    <p className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                      <Smartphone className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                      Synced with the Imaginé Android app
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#38BDF8]">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Private
                </span>
              </div>

              <div className="liquid-glass-well mt-4 flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p
                  data-selectable="true"
                  className="wt-selectable font-mono text-xl font-bold tracking-[0.14em] text-white sm:text-2xl"
                >
                  {friendCode || "IMG-••••••"}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!friendCode}
                    onClick={() => void handleCopyFriendCode()}
                    className="liquid-btn-primary liquid-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    {copiedId ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy ID
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={rotatingId}
                    onClick={() => void handleRotateFriendCode()}
                    className="liquid-glass-pill liquid-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white hover:border-[#38BDF8]/40 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
                  >
                    <RefreshCw
                      className={
                        rotatingId
                          ? "h-3.5 w-3.5 animate-spin text-[#38BDF8]"
                          : "h-3.5 w-3.5 text-[#38BDF8]"
                      }
                      aria-hidden="true"
                    />
                    {rotatingId ? "Rotating..." : "Rotate ID"}
                  </button>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#A1A1AA]">
                Share this ID with friends on the Imaginé Android app for private direct messaging.
              </p>
            </article>

            {/* Profile Details Card */}
            <ProfileDetailsForm
              key={`${identity.id}|${identity.name}|${identity.bio}|${identity.favoritePlace}`}
              identity={identity}
            />
          </>
        )}

        {/* Fullscreen App & Session Actions */}
        <article className="liquid-glass space-y-3 rounded-[26px] border border-white/[0.12] p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="liquid-glass-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-[#38BDF8]">
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Fullscreen App Mode
                </h2>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  {pwa.isStandalone
                    ? "Running edge-to-edge with zero browser bars."
                    : "Install Imaginé to your Home Screen for edge-to-edge cinema."}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFullscreenPromptOpen(true)}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white hover:border-[#38BDF8]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              {pwa.isStandalone ? "App Status" : "Setup Guide"}
            </button>
          </div>

          {isSignedIn && (
            <>
              <div aria-hidden="true" className="border-t border-white/[0.08]" />
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="liquid-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/12 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/50"
              >
                {signingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                )}
                {signingOut ? "Signing Out..." : "Sign Out"}
              </button>
            </>
          )}
        </article>
      </div>

      <AppFullscreenPrompt
        isOpen={fullscreenPromptOpen}
        onClose={() => setFullscreenPromptOpen(false)}
      />
    </section>
  );
}

function ProfileDetailsForm({ identity }: { identity: LocalIdentity }) {
  const [displayName, setDisplayName] = useState(identity.name);
  const [bio, setBio] = useState(identity.bio);
  const [favoritePlace, setFavoritePlace] = useState(identity.favoritePlace);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError("Display name is required.");
      return;
    }

    setError("");
    setSavedMessage("");
    setSaving(true);
    const result = await saveProfileDetailsOnServer({
      displayName: cleanName,
      bio,
      favoritePlace,
      roleBadge: identity.roleBadge || "Member",
    });
    setSaving(false);

    if (result.error || !result.profile || !result.profile.id.startsWith("acct_")) {
      setError(result.error || "Could not save profile details.");
      return;
    }

    signInWithProfile(result.profile);
    setSavedMessage("Profile details saved.");
    showToast("Profile saved", "success");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="liquid-glass space-y-4 rounded-[26px] border border-white/[0.14] p-5"
    >
      <div>
        <h2 className="text-sm font-semibold text-white sm:text-base">
          Profile Details
        </h2>
        <p className="mt-0.5 text-xs text-[#A1A1AA]">
          Shown to friends inside synchronized screening rooms.
        </p>
      </div>

      <div>
        <label
          htmlFor="settings-display-name"
          className="block text-xs font-medium text-[#A1A1AA]"
        >
          Display Name
        </label>
        <input
          id="settings-display-name"
          type="text"
          maxLength={40}
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            if (error) setError("");
            if (savedMessage) setSavedMessage("");
          }}
          className="liquid-glass-well mt-1.5 min-h-[46px] w-full rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/55 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="settings-bio"
          className="block text-xs font-medium text-[#A1A1AA]"
        >
          Bio
        </label>
        <textarea
          id="settings-bio"
          rows={2}
          maxLength={160}
          value={bio}
          onChange={(e) => {
            setBio(e.target.value);
            if (savedMessage) setSavedMessage("");
          }}
          placeholder="Write a short note or favorite movie genre..."
          className="liquid-glass-well mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/55 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="settings-favorite-place"
          className="block text-xs font-medium text-[#A1A1AA]"
        >
          Favorite Place
        </label>
        <div className="relative mt-1.5">
          <MapPin
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            id="settings-favorite-place"
            type="text"
            maxLength={80}
            value={favoritePlace}
            onChange={(e) => {
              setFavoritePlace(e.target.value);
              if (savedMessage) setSavedMessage("");
            }}
            placeholder="City, theater room, or favorite spot..."
            className="liquid-glass-well min-h-[46px] w-full rounded-2xl pl-10 pr-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/55 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2 text-xs text-rose-200"
        >
          {error}
        </p>
      )}

      {savedMessage && (
        <p
          role="status"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2 text-xs text-emerald-200"
        >
          {savedMessage}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60 sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
      >
        {saving ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Check className="h-4 w-4" aria-hidden="true" />
        )}
        Save Changes
      </button>
    </form>
  );
}
