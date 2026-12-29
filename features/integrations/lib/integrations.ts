export const INTEGRATION_KINDS = ["slack", "webhook"] as const;
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number];

export const MAX_INTEGRATIONS = 30;

export const INTEGRATION_LABELS: Record<IntegrationKind, string> = {
  slack: "Slack channel",
  webhook: "Webhook",
};

/** What's wrong with an address someone entered. Null when it can be used. */
export function addressProblem(kind: IntegrationKind, address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "Enter the full address, starting with https://";
  }
  if (url.protocol !== "https:") return "The address has to start with https://";
  if (url.username || url.password) return "Leave the user name and password out of the address";
  if (
    kind === "slack" &&
    (url.host !== "hooks.slack.com" || !/^\/services\/\w+\/\w+\/\w+$/.test(url.pathname))
  ) {
    return "That isn't a Slack webhook address. It starts with https://hooks.slack.com/services/";
  }
  return null;
}

/** Slack reads these three characters as markup, for links and for @channel. */
const slackEscape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function slackText(input: {
  message: string;
  job: { title: string; url: string };
  candidate: { name: string; url: string } | null;
}): string {
  const link = (url: string, label: string) =>
    `<${url}|${slackEscape(label).replace(/\|/g, "/")}>`;
  const about = [
    ...(input.candidate ? [link(input.candidate.url, input.candidate.name)] : []),
    link(input.job.url, input.job.title),
  ];
  return `${slackEscape(input.message)}\n${about.join(" · ")}`;
}
