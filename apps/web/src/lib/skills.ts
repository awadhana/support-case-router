import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';

export interface Skill {
  skill: string;
  label: string;
}

/** The skill catalogue from the API (DL-39). It does not change while the app runs. */
export function useSkills() {
  const query = useQuery({
    queryKey: ['skills'],
    queryFn: () => api.get<{ skills: Skill[] }>('/api/skills'),
    staleTime: Infinity,
  });
  const skills = query.data?.skills ?? [];
  /** A skill's display name; the id until the catalogue has loaded. */
  const label = (id: string) => skills.find((s) => s.skill === id)?.label ?? id;
  return { skills, label };
}
