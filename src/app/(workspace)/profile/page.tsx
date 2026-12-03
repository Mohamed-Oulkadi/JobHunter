import { requireSession } from "@/lib/session";
import { getFullProfile } from "@/server/services/profile.service";
import { ProfileShell } from "@/components/profile/profile-shell";

export default async function MasterProfilePage() {
  const session = await requireSession();
  const initialData = await getFullProfile(session.user.id);

  return <ProfileShell initialData={initialData} />;
}
