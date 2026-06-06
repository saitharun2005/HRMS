export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Generate login URL at runtime so redirect URI reflects the current origin.
export const getLoginUrl = () => {
  const oauthPortalUrl = import.meta.env.VITE_OAUTH_PORTAL_URL;
  const appId = import.meta.env.VITE_APP_ID || "default-app-id";
  const redirectUri = `${window.location.origin}/api/oauth/callback`;
  const state = btoa(redirectUri);

  try {
    // Graceful fallback to current origin if VITE_OAUTH_PORTAL_URL is not configured
    const baseUrl = (oauthPortalUrl && oauthPortalUrl.startsWith("http")) 
      ? oauthPortalUrl 
      : window.location.origin;

    const url = new URL("/app-auth", baseUrl);
    url.searchParams.set("appId", appId);
    url.searchParams.set("redirectUri", redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("type", "signIn");

    return url.toString();
  } catch (error) {
    console.error("[LoginURL] Failed to compile login redirect link:", error);
    return `${window.location.origin}/`;
  }
};
