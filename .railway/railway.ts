import { defineRailway, github, project, service, volume } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "churchybot-part-deux";
export default defineRailway(() => {
  // Persisted bot state (plusplus, quotes, reminders, ...). The Dockerfile sets
  // CHURCHYBOT_DATA_DIR=/data, so this must stay mounted at /data.
  const data = volume("churchybot-part-deux-volume-kEhI", { region: "iad", sizeMB: 500 });

  const churchybotPartDeux = service("churchybot-part-deux", {
    source: github("seriallos/churchybot-part-deux", { branch: "master", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    deploy: { restartPolicyType: "ALWAYS" },
    replicas: { "iad": 1 },
    volumeMounts: { "/data": data },
  });

  return project("churchybot", {
    variables: { managed: false },
    resources: [data, churchybotPartDeux],
  });
});
