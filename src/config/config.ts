export const BASE_URL = "https://limitter-api-production.up.railway.app";
// Web OAuth client from the Firebase project (Authentication > Google). Public
// by design: it identifies the app to Google, it is not a secret.
export const GOOGLE_WEB_CLIENT_ID =
  "642984588666-5l4tbuc4gn7mqe2ac5htedhq05b9upoa.apps.googleusercontent.com";
export const API = {
  SetupAccount: "/api/auth/setup-account",
  Bootstrap: "/api/auth/bootstrap",
  Login: "/api/auth/login",
  Logout: "/api/auth/logout",
  ResendVerification: "/api/auth/resend-verification",
  ForgotPassword: "/api/auth/forgot-password",

  RegisterDevice: "/api/devices/register",
  GetDevices: "/api/devices",
  DeviceFcmToken: "/api/devices/fcm-token",
  ReplaceDevice: "/api/devices/replace",

  Policies: "/api/policies",
  DayStart: "/api/account/day-start",

  UsageTick: "/api/usage/tick",
  UsageRecord: "/api/usage/record",
  UsageDaily: "/api/usage/daily",
  UsageWeekly: "/api/usage/weekly",
  UsageRemaining: "/api/usage/remaining",

  AccountProfile: "/api/account/profile",
  PlanLimits: "/api/account/plan-limits",

  OverrideUse: "/api/overrides/use",
  OverrideHistory: "/api/overrides/history",
  OverrideBalance: "/api/overrides/balance",

  BillingVerifyPurchase: "/api/billing/verify-purchase",
  BillingRefresh: "/api/billing/refresh",
  BillingPurchases: "/api/billing/purchases",

  AnalyticsEvent: "/api/analytics/event",
};
