import { getServerEnv } from "@/lib/env";
import { requireSession } from "@/lib/session";
import { listApiKeys } from "@/server/services/api-key.service";
import { IntegrationsManager } from "@/components/settings/integrations-manager";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireSession();
  const keys = await listApiKeys(session.user.id);
  const defaultAppOrigin = getServerEnv().BETTER_AUTH_URL.replace(/\/+$/, "");

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
      <IntegrationsManager
        initialKeys={keys}
        defaultAppOrigin={defaultAppOrigin}
      />
    </div>
  );
}
