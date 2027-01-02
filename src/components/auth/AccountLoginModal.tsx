"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  Hash,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  User,
  UserPlus,
  X,
} from "lucide-react";
import {
  signInWithProfile,
  signOutIdentity,
  updateTabIdentityAvatar,
  type LocalIdentity,
} from "@/lib/identity";
import {
  clearProfileAvatarOnServer,
  rotateFriendCodeOnServer,
  saveProfileDetailsOnServer,
  signInWithEmailOnServer,
  signOutOnServer,
  signUpWithEmailOnServer,
  uploadProfileAvatarOnServer,
} from "@/lib/profiles";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface AccountLoginModalProps {
  isOpen: boolean;
  identity: LocalIdentity;
  initialMode?: "switch" | "edit";
  onClose: () => void;
  onAuthSuccess?: () => void;
}

export function AccountLoginModal({
  isOpen,
  identity,
  initialMode = "switch",
  onClose,
  onAuthSuccess,
}: AccountLoginModalProps) {
  if (!isOpen) return null;

  return (
    <AccountLoginModalContent
      key={`${initialMode}-${identity.id}`}
      isOpen={isOpen}
      identity={identity}
      initialMode={initialMode}
      onClose={onClose}
      onAuthSuccess={onAuthSuccess}
    />
  );
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function AccountLoginModalContent({
  isOpen,
  identity,
  initialMode,
  onClose,
  onAuthSuccess,
}: {
  isOpen: boolean;
  identity: LocalIdentity;
  initialMode: "switch" | "edit";
  onClose: () => void;
  onAuthSuccess?: () => void;
}) {
  const isSignedIn =
    identity.isSignedIn &&
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  // Unauthenticated view state (Sign In vs Create Account)
  const [authTab, setAuthTab] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayNameInput, setDisplayNameInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Authenticated view state (Profile / DP / Friend ID / Edit Details / Sign Out)
  const [mode, setMode] = useState<"overview" | "edit">(
    initialMode === "edit" ? "edit" : "overview"
  );
  const [authError, setAuthError] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState("");

  const [rotatedCodeOverride, setRotatedCodeOverride] = useState<string>("");
  const [rotatingCode, setRotatingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [editName, setEditName] = useState(identity.name);
  const [editBio, setEditBio] = useState(identity.bio);
  const [editPlace, setEditPlace] = useState(identity.favoritePlace);
  const [savingDetails, setSavingDetails] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeFriendCode = (rotatedCodeOverride || identity.friendCode || "").trim();

  const handleAuthSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setAuthError("Enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      setAuthError(
        authTab === "signup"
          ? "Create a password with at least 6 characters."
          : "Enter your password (at least 6 characters)."
      );
      return;
    }

    if (authTab === "signup") {
      if (!displayNameInput.trim()) {
        setAuthError("Enter your name so friends see it in rooms.");
        return;
      }
      if (password !== confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
    }

    setSubmittingAuth(true);
    const result =
      authTab === "signup"
        ? await signUpWithEmailOnServer({
            email: cleanEmail,
            password,
            confirmPassword,
            displayName: displayNameInput.trim(),
          })
        : await signInWithEmailOnServer({
            email: cleanEmail,
            password,
          });
    setSubmittingAuth(false);

    if (result.error || !result.profile || !result.profile.id.startsWith("acct_")) {
      setAuthError(result.error || "Authentication failed.");
      return;
    }

    signInWithProfile(result.profile);
    showToast(
      authTab === "signup" ? "Account created & signed in" : "Signed in",
      "success"
    );
    onAuthSuccess?.();
    onClose();
  };

  const handleAvatarFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !isSignedIn) return;

    setAuthError("");
    setAvatarNotice("");
    setUploadingAvatar(true);

    const result = await uploadProfileAvatarOnServer({ file });
    setUploadingAvatar(false);

    if (result.error || !result.avatarUrl) {
      setAuthError(result.error || "Could not upload profile picture.");
      return;
    }

    if (result.profile && result.profile.id.startsWith("acct_")) {
      signInWithProfile(result.profile);
    } else {
      updateTabIdentityAvatar(result.avatarUrl);
    }
    setAvatarNotice("Profile picture updated");
    showToast("Profile picture updated", "success");
  };

  const handleRemoveAvatar = async () => {
    if (!isSignedIn || !identity.avatarUrl) return;
    setAuthError("");
    setAvatarNotice("");
    setRemovingAvatar(true);

    const result = await clearProfileAvatarOnServer();
    setRemovingAvatar(false);

    if (result.error) {
      setAuthError(result.error);
      return;
    }

    if (result.profile && result.profile.id.startsWith("acct_")) {
      signInWithProfile(result.profile);
    } else {
      updateTabIdentityAvatar("");
    }
    setAvatarNotice("Profile picture removed");
    showToast("Profile picture removed", "info");
  };

  const handleCopyFriendCode = async () => {
    if (!activeFriendCode) return;
    const ok = await copyTextSafe(activeFriendCode);
    if (!ok) {
      setAuthError("Could not copy Friend ID. Copy it manually.");
      return;
    }
    setCopiedCode(true);
    showToast("Friend ID copied", "success");
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedCode(false);
    }, 2000);
  };

  const handleRotateFriendCode = async () => {
    if (!isSignedIn || rotatingCode) return;
    setAuthError("");
    setCopiedCode(false);
    setRotatingCode(true);

    const result = await rotateFriendCodeOnServer();
    setRotatingCode(false);

    if (result.error) {
      setAuthError(result.error);
      return;
    }

    if (result.profile && result.profile.id.startsWith("acct_")) {
      signInWithProfile(result.profile);
    }

    const nextCode = result.profile?.friendCode;
    if (nextCode) {
      setRotatedCodeOverride(nextCode);
    }
    showToast("New Friend ID generated", "success");
  };

  const handleSaveDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = editName.trim();
    if (!cleanName) {
      setAuthError("Display name is required.");
      return;
    }

    setAuthError("");
    setSaveMessage("");
    setSavingDetails(true);

    const result = await saveProfileDetailsOnServer({
      displayName: cleanName,
      bio: editBio,
      favoritePlace: editPlace,
      roleBadge: identity.roleBadge || "Member",
    });

    setSavingDetails(false);

    if (result.error || !result.profile || !result.profile.id.startsWith("acct_")) {
      setAuthError(result.error || "Could not save profile details.");
      return;
    }

    signInWithProfile(result.profile);
    setSaveMessage("Saved to your account!");
    showToast("Profile saved", "success");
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
      onClose();
    }
  };

  const isBusy =
    submittingAuth ||
    uploadingAvatar ||
    removingAvatar ||
    rotatingCode ||
    savingDetails ||
    signingOut;

  return (
    <GlassSheetModal
      isOpen={isOpen}
      onClose={onClose}
      labelledBy="account-login-title"
      maxWidthClassName="max-w-md"
      dismissDisabled={isBusy}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Imaginé Account
          </p>
          <h2 id="account-login-title" className="mt-0.5 text-lg font-semibold text-white">
            {!isSignedIn
              ? authTab === "signin"
                ? "Sign In"
                : "Create Account"
              : mode === "edit"
                ? "Edit Profile"
                : "Your Account"}
          </h2>
        </div>
        <button
          type="button"
          disabled={isBusy}
          onClick={onClose}
          aria-label="Close account modal"
          className="liquid-glass-pill liquid-press -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {!isSignedIn ? (
        <div className="mt-4 space-y-4">
          <div className="liquid-glass-well grid grid-cols-2 gap-1 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => {
                setAuthTab("signin");
                setAuthError("");
              }}
              className={cn(
                "liquid-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                authTab === "signin"
                  ? "liquid-btn-primary text-[#07090F]"
                  : "text-[#A1A1AA] hover:text-white"
              )}
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab("signup");
                setAuthError("");
              }}
              className={cn(
                "liquid-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                authTab === "signup"
                  ? "liquid-btn-primary text-[#07090F]"
                  : "text-[#A1A1AA] hover:text-white"
              )}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Account
            </button>
          </div>

          {authError && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
            >
              {authError}
            </p>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authTab === "signup" && (
              <div>
                <label htmlFor="auth-display-name" className="block text-xs font-medium text-[#A1A1AA]">
                  Your Name
                </label>
                <div className="relative mt-1">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-display-name"
                    type="text"
                    maxLength={40}
                    value={displayNameInput}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    placeholder="Enter your name"
                    className="liquid-glass-well min-h-[46px] w-full rounded-2xl pl-10 pr-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#A1A1AA]">
                Email Address
              </label>
              <div className="relative mt-1">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="liquid-glass-well min-h-[46px] w-full rounded-2xl pl-10 pr-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#A1A1AA]">
                {authTab === "signup" ? "Create Password" : "Password"}
              </label>
              <div className="relative mt-1">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={authTab === "signup" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authTab === "signup" ? "At least 6 characters" : "Enter your password"}
                  className="liquid-glass-well min-h-[46px] w-full rounded-2xl pl-10 pr-12 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="liquid-press absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {authTab === "signup" && (
              <div>
                <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-[#A1A1AA]">
                  Confirm Password
                </label>
                <div className="relative mt-1">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="liquid-glass-well min-h-[46px] w-full rounded-2xl pl-10 pr-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submittingAuth}
              className="liquid-btn-primary liquid-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              {submittingAuth ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : authTab === "signup" ? (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              ) : (
                <LogIn className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submittingAuth
                  ? authTab === "signup"
                    ? "Creating Account..."
                    : "Signing In..."
                  : authTab === "signup"
                    ? "Create Account & Sign In"
                    : "Sign In"}
              </span>
            </button>
          </form>

          <p className="text-center text-[11px] leading-relaxed text-[#A1A1AA]">
            Each email account gets its own private DP and personal sticker vault — completely separate between accounts.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* DP Uploader & Active Account Card */}
          <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="relative shrink-0">
                <UserAvatar
                  avatarUrl={identity.avatarUrl}
                  initials={identity.initials}
                  avatarColor={identity.avatarColor}
                  alt={`${identity.name} profile picture`}
                  className="h-14 w-14 text-sm ring-1 ring-white/25"
                />
                {(uploadingAvatar || removingAvatar) && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/65 transition-opacity">
                    <Loader2 className="h-5 w-5 animate-spin text-sky-300" aria-hidden="true" />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">
                  {identity.name}
                </p>
                {identity.email && (
                  <p className="truncate text-[11px] text-[#A1A1AA]">{identity.email}</p>
                )}
                <p className="truncate text-[11px] text-sky-300/90">
                  {avatarNotice ||
                    (identity.avatarUrl ? "Profile photo active" : "Signed in & synced")}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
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
                disabled={isBusy}
                onClick={() => avatarInputRef.current?.click()}
                className="liquid-btn-primary liquid-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Change DP</span>
              </button>

              {identity.avatarUrl && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRemoveAvatar()}
                  aria-label="Remove profile picture"
                  title="Remove DP"
                  className="liquid-glass-pill liquid-press inline-flex h-11 w-11 items-center justify-center rounded-full text-rose-200 hover:border-rose-400/40 hover:bg-rose-500/15 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Unique Sign-In Friend ID (IMG-XXXXXX) */}
          <div className="liquid-glass-well flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-sky-400/20 bg-[#0D1322]/90 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/10 text-sky-300">
                <Hash className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-300/90">
                  Friend ID
                </p>
                <p
                  data-selectable="true"
                  className="wt-selectable truncate font-mono text-sm font-bold tracking-[0.12em] text-white"
                >
                  {activeFriendCode || "Tap New Code"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy || !activeFriendCode}
                onClick={() => void handleCopyFriendCode()}
                aria-label="Copy Friend ID"
                className="liquid-glass-pill liquid-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold text-white hover:border-sky-400/40 disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    <span className="text-emerald-200">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRotateFriendCode()}
                aria-label="Generate new Friend ID"
                className="liquid-glass-pill liquid-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold text-sky-200 hover:border-sky-400/45 hover:text-white disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5 text-sky-300", rotatingCode && "animate-spin")}
                  aria-hidden="true"
                />
                <span>{rotatingCode ? "Updating..." : "New Code"}</span>
              </button>
            </div>
          </div>

          {/* Mode toggle */}
          <div className="liquid-glass-well grid grid-cols-2 gap-1 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => {
                setMode("overview");
                setAuthError("");
              }}
              className={cn(
                "liquid-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                mode === "overview"
                  ? "liquid-btn-primary text-[#07090F]"
                  : "text-[#A1A1AA] hover:text-white"
              )}
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("edit");
                setAuthError("");
                setSaveMessage("");
              }}
              className={cn(
                "liquid-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                mode === "edit"
                  ? "liquid-btn-primary text-[#07090F]"
                  : "text-[#A1A1AA] hover:text-white"
              )}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Profile
            </button>
          </div>

          {authError && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
            >
              {authError}
            </p>
          )}

          {mode === "overview" ? (
            <div className="space-y-3">
              <div className="liquid-glass-well space-y-1.5 rounded-2xl p-3.5 text-xs text-[#D4D4D8]">
                <p>
                  <span className="text-[#A1A1AA]">Signed in as:</span>{" "}
                  <strong className="text-white">{identity.name}</strong>
                </p>
                {identity.email && (
                  <p className="truncate">
                    <span className="text-[#A1A1AA]">Email:</span>{" "}
                    <span className="text-white">{identity.email}</span>
                  </p>
                )}
                <p>
                  <span className="text-[#A1A1AA]">Sticker Vault:</span>{" "}
                  <span className="text-sky-300">Private sticker vault synced</span>
                </p>
                {identity.favoritePlace && (
                  <p>
                    <span className="text-[#A1A1AA]">Favorite Spot:</span>{" "}
                    <span className="text-white">{identity.favoritePlace}</span>
                  </p>
                )}
                {identity.bio && (
                  <p className="pt-1 text-[#A1A1AA]">{identity.bio}</p>
                )}
              </div>

              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="liquid-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/15 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/50"
              >
                {signingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                )}
                {signingOut ? "Signing Out..." : "Sign Out"}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveDetails} className="space-y-3">
              <div>
                <label htmlFor="profile-edit-name" className="block text-xs font-medium text-[#A1A1AA]">
                  Display Name
                </label>
                <input
                  id="profile-edit-name"
                  type="text"
                  maxLength={40}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="liquid-glass-well mt-1 min-h-[46px] w-full rounded-xl px-3.5 text-base text-white focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="profile-edit-bio" className="block text-xs font-medium text-[#A1A1AA]">
                  About / Message
                </label>
                <textarea
                  id="profile-edit-bio"
                  rows={2}
                  maxLength={180}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Write a personal note or detail..."
                  className="liquid-glass-well mt-1 w-full rounded-xl px-3.5 py-2.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="profile-edit-place" className="block text-xs font-medium text-[#A1A1AA]">
                  Favorite Place
                </label>
                <div className="relative mt-1">
                  <MapPin
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                    aria-hidden="true"
                  />
                  <input
                    id="profile-edit-place"
                    type="text"
                    maxLength={120}
                    value={editPlace}
                    onChange={(e) => setEditPlace(e.target.value)}
                    placeholder="City, theater room, or favorite spot..."
                    className="liquid-glass-well min-h-[46px] w-full rounded-xl pl-9 pr-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                  />
                </div>
              </div>

              {saveMessage && (
                <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-200">
                  {saveMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={savingDetails}
                className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                {savingDetails ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                Save Profile Details
              </button>
            </form>
          )}
        </div>
      )}
    </GlassSheetModal>
  );
}
