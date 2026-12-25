export type ProjectStatus = "active" | "scaffold" | "deprecated" | "archived";

export type Project = {
  name: string;
  repo: string;
  summary: string;
  status: ProjectStatus;
  url?: string;
  replacedBy?: string;
};

export const projects: Project[] = [
  {
    name: "identity",
    repo: "https://github.com/Indy-Center/identity",
    status: "active",
    url: "https://auth.flyindycenter.com",
    summary:
      "Centralized identity Worker for *.flyindycenter.com. Owns VATSIM Connect OAuth, session cookies, users and roles, and exposes one typed RPC method over service bindings.",
  },
  {
    name: "community-website",
    repo: "https://github.com/Indy-Center/community-website",
    status: "active",
    url: "https://flyindycenter.com",
    summary:
      "SvelteKit app serving flyindycenter.com — roster, events, feedback, visit requests and admin tooling. Still runs its own session system; migration to identity is planned but not started.",
  },
  {
    name: "charts",
    repo: "https://github.com/Indy-Center/charts",
    status: "active",
    url: "https://charts.flyindycenter.com",
    summary:
      "SvelteKit app serving charts.flyindycenter.com — FAA terminal procedures for the current AIRAC cycle. The reference implementation for consuming identity.",
  },
  {
    name: "developer-portal",
    repo: "https://github.com/Indy-Center/developer-portal",
    status: "active",
    url: "https://tech.flyindycenter.com",
    summary:
      "This site. Astro and Starlight on Cloudflare Workers; every page has an edit link.",
  },
  {
    name: "discord-bot",
    repo: "https://github.com/Indy-Center/discord-bot",
    status: "active",
    summary:
      "Hono Worker bridging Discord forum posts to GitHub issues. Moderators triage with /accept, /deny and /done; issue closes sync back to the thread.",
  },
  {
    name: "adapter-cloudflare",
    repo: "https://github.com/Indy-Center/adapter-cloudflare",
    status: "active",
    summary:
      "Fork of @sveltejs/adapter-cloudflare, Workers-only, fixing the build output path so a custom worker entrypoint can coexist with SvelteKit's fetch handler.",
  },
  {
    name: "infrastructure",
    repo: "https://github.com/Indy-Center/infrastructure",
    status: "active",
    summary:
      "GitOps repository (ArgoCD + Kustomize) for the k3s cluster — ingress, cert-manager, sealed secrets, and manifests for every Kubernetes-hosted service. The cluster is being phased out: it takes no new services, and ict replaced controller-tools, the last one it served to members.",
  },
  {
    name: "docker-infrastructure",
    repo: "https://github.com/Indy-Center/docker-infrastructure",
    status: "active",
    summary:
      "Traefik and the backup runner for each VPS server — TLS for *.flyindycenter.com with one Let's Encrypt wildcard, routing to every app container on its server — deployed by GitHub Actions to every server. Also holds the example app every VPS-hosted repository copies, and each server's base setup.",
  },
  {
    name: "indy-larry",
    repo: "https://github.com/Indy-Center/indy-larry",
    status: "active",
    summary:
      "Discord bot that keeps one embed per Indy Center facility up to date with who's staffed on vNAS, polling the controller feed every 30 seconds. Runs on ALEXANDRIA. Its Worker (worker/) sends Discord messages for other Workers and runs the role sync.",
  },
  {
    name: "payload",
    repo: "https://github.com/Indy-Center/payload",
    status: "active",
    url: "https://cms.flyindycenter.com",
    summary:
      "The Payload content management system, run in Docker on ALEXANDRIA. Staff edit content in its admin panel — courseware, partners — and other Indy Center sites read it over its REST API.",
  },
  {
    name: "postiz",
    repo: "https://github.com/Indy-Center/postiz",
    status: "active",
    url: "https://social.flyindycenter.com",
    summary:
      "Social media scheduler the events team uses to draft, schedule and publish posts to Discord, YouTube, Facebook and Instagram. Runs Postiz's published image in Docker on ALEXANDRIA, as a trial deployment.",
  },
  {
    name: "moodle",
    repo: "https://github.com/Indy-Center/moodle",
    status: "active",
    url: "https://moodle.flyindycenter.com",
    summary:
      "Moodle, Indy Center's learning management system, run in Docker on ALEXANDRIA. Students and instructors use its web pages; people sign in with Moodle's own accounts, not with identity.",
  },
  {
    name: "teamspeak-server",
    repo: "https://github.com/Indy-Center/teamspeak-server",
    status: "active",
    summary:
      "The TeamSpeak 3 voice server on ALEXANDRIA, run from the official image, with its backup recipe. Also holds teamspeak-bot (bot/), which runs beside it and sets members' TeamSpeak server groups over ServerQuery for larry's role sync.",
  },
  {
    name: "vatisfiles",
    repo: "https://github.com/Indy-Center/vatisfiles",
    status: "active",
    summary:
      "vATIS profile configs kept current per AIRAC cycle by a scheduled Action that bumps the profile serial. Consumed by controllers' vATIS clients.",
  },
  {
    name: "airports-redirect-worker",
    repo: "https://github.com/Indy-Center/airports-redirect-worker",
    status: "active",
    url: "https://airports.indy.center",
    summary:
      "One-purpose Worker that redirects airports.indy.center to the wiki's pilots section.",
  },
  {
    name: "triage",
    repo: "https://github.com/Indy-Center/triage",
    status: "active",
    summary:
      "Issues-only repository used as a lightweight cross-cutting backlog. No code by design.",
  },
  {
    name: "controller-tools",
    repo: "https://github.com/Indy-Center/controller-tools",
    status: "deprecated",
    replacedBy: "ict",
    summary:
      "The old ATC tools web app — airspace map, restrictions, charts search — at tools.flyindycenter.com until ict took over that address in December 2026. A Docker image deployed on the k3s cluster via ArgoCD; it still runs there, with no hostname pointing at it.",
  },
  {
    name: "ict",
    repo: "https://github.com/Indy-Center/ict",
    status: "active",
    url: "https://tools.flyindycenter.com",
    summary:
      "SvelteKit app serving tools.flyindycenter.com — a launcher for the vNAS tools, Charts and the wiki, and a routing watch list that flags departures needing a reroute. Reads the signed-in member's session from identity. Replaced controller-tools, and redirects its old /charts, /airspace and /restrictions pages.",
  },
  {
    name: "tools",
    repo: "https://github.com/Indy-Center/tools",
    status: "scaffold",
    url: "https://app.controller.tools",
    summary:
      "An earlier Cloudflare Workers rewrite of controller-tools, deployed to app.controller.tools. Ships the airspace restrictions viewer. ict, not this, replaced controller-tools.",
  },
  {
    name: "docs",
    repo: "https://github.com/Indy-Center/docs",
    status: "deprecated",
    replacedBy: "developer-portal",
    summary:
      "MkDocs technical docs site built as a Docker image and deployed on the cluster. Stale since February 2025 and superseded by this portal.",
  },
  {
    name: "wiki",
    repo: "https://github.com/Indy-Center/wiki",
    status: "active",
    url: "https://wiki.flyindycenter.com",
    summary:
      "The Indy Center Wiki: the official Wiki.js 2 image on ALEXANDRIA, with its data in Docker volumes and backed up nightly. Editors change the wiki in the wiki itself; the repository holds only how it runs.",
  },
  {
    name: "vatsim-data-ingestor",
    repo: "https://github.com/Indy-Center/vatsim-data-ingestor",
    status: "active",
    summary:
      "Pulls the VATSIM data feed and rebroadcasts it over ZeroMQ. Runs on the k3s cluster, internal only. Not maintained — don't build against it.",
  },
  {
    name: "vatsim-data-event-processor",
    repo: "https://github.com/Indy-Center/vatsim-data-event-processor",
    status: "active",
    summary:
      "Consumes the ingestor feed and derives events, backed by Redis. Runs on the k3s cluster, internal only. Not maintained — don't build against it.",
  },
  {
    name: "vatsim-activity",
    repo: "https://github.com/Indy-Center/vatsim-activity",
    status: "scaffold",
    summary:
      "SvelteKit activity dashboard prototype deployed to an internal host. Still renders mock data.",
  },
  {
    name: "indy-discord-bot",
    repo: "https://github.com/Indy-Center/indy-discord-bot",
    status: "active",
    summary:
      "Earlier Discord bot that gamifies event participation via a passphrase-claimed role. Distinct from discord-bot; untouched since November 2025.",
  },
  {
    name: "flight-plan-manager",
    repo: "https://github.com/Indy-Center/flight-plan-manager",
    status: "archived",
    replacedBy: "direct VATSIM feed fetch inside controller-tools",
    summary:
      "Postgres and RabbitMQ API for storing flight plans. No cluster manifest exists, and controller-tools fetches the VATSIM feed directly instead.",
  },
  {
    name: "scheddy",
    repo: "https://github.com/Indy-Center/scheddy",
    status: "scaffold",
    summary:
      "Fork of ZTL ARTCC's training scheduler. No Indy Center commits, no deployment, and nothing references it — an evaluation that was never adopted.",
  },
  {
    name: "vatsim-radar-zidsectors",
    repo: "https://github.com/Indy-Center/vatsim-radar-zidsectors",
    status: "active",
    summary:
      "Fork of the third-party VATSIM Radar client carrying ZID-specific sector definitions rebased on upstream.",
  },
];
