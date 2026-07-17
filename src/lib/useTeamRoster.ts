import { useEffect, useState } from 'react';
import { filterAssigneeDropdownUsers } from './assigneeUsers';
import {
  findMemberByToken,
  memberDisplayName,
  memberInitials,
  type TeamMember,
} from './teamMemberUtils';

export type { TeamMember };
export { findMemberByToken, memberDisplayName, memberInitials };
import { collection, query } from '@/lib/fs';
import { db } from './firebase';
import {
  FIRESTORE_SHARED_KEYS,
  subscribeToSharedQuery,
} from './firestoreSubscribe';

const AV_COLORS = ['#5B52C8', '#0E8A62', '#1A5FA8', '#B86E00', '#9B2C7E', '#C24A24'];
const AV_BG_COLORS = ['#EEECFB', '#E6F5EF', '#E8F1FB', '#FEF3E2', '#F5E6F5', '#FDEEE8'];

function assignColors(members: TeamMember[]): TeamMember[] {
  return members
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m, idx) => ({
      ...m,
      av: AV_COLORS[idx % AV_COLORS.length],
      avBg: AV_BG_COLORS[idx % AV_BG_COLORS.length],
    }));
}

export function useTeamRoster() {
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let whitelistData: Record<string, unknown>[] = [];
    let usersData: Record<string, unknown>[] = [];
    let whitelistReady = false;
    let usersReady = false;

    const merge = () => {
      if (!whitelistReady || !usersReady) return;

      const mergedMap = new Map<string, TeamMember>();

      whitelistData.forEach((d) => {
        const email = (d.email as string)?.toLowerCase().trim() || (d.id as string).toLowerCase();
        if (d.name) {
          const wlAvenger = (d.avengerName as string)?.trim() || undefined;
          mergedMap.set(email, {
            name: String(d.name).trim(),
            email,
            role: (d.designation as string) || (d.role as string) || 'Team Member',
            avengerName: wlAvenger,
          });
        }
      });

      usersData.forEach((d) => {
        const email = (d.email as string)?.toLowerCase().trim() || (d.id as string).toLowerCase();
        const nameFromUser = ((d.displayName as string) || (d.name as string))?.trim();
        const status = (d.status as string) || 'active';
        const avengerName = (d.avengerName as string)?.trim() || undefined;

        if (mergedMap.has(email)) {
          const existing = mergedMap.get(email)!;
          mergedMap.set(email, {
            ...existing,
            id: d.id as string,
            status,
            avengerName: avengerName || existing.avengerName,
            name:
              nameFromUser && (!existing.name || existing.name.includes('.'))
                ? nameFromUser
                : existing.name,
          });
        } else {
          mergedMap.set(email, {
            id: d.id as string,
            name: nameFromUser || email.split('@')[0],
            email,
            role: (d.role as string) || 'Team Member',
            status,
            avengerName,
          });
        }
      });

      setTeamMembers(
        assignColors(filterAssigneeDropdownUsers(Array.from(mergedMap.values())))
      );
      setLoading(false);
    };

    const unsubWhitelist = subscribeToSharedQuery<Record<string, unknown>>(
      FIRESTORE_SHARED_KEYS.whitelist,
      () => query(collection(db, 'whitelist')),
      (items) => {
        whitelistData = items;
        whitelistReady = true;
        merge();
      }
    );

    const unsubUsers = subscribeToSharedQuery<Record<string, unknown>>(
      FIRESTORE_SHARED_KEYS.users,
      () => query(collection(db, 'users')),
      (items) => {
        usersData = items;
        usersReady = true;
        merge();
      }
    );

    return () => {
      unsubWhitelist();
      unsubUsers();
    };
  }, []);

  return { teamMembers, loading };
}

