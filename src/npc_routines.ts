export type NpcRoutineInput = {
  id: string;
  category: string;
  homeDistrict: string;
  workDistrict: string;
  hourUtc: number;
  dayOfWeekUtc: number;
};

export type NpcRoutinePlan = {
  activity: string;
  district: string;
  mood: string;
  energyDelta: number;
  income: number;
  description: string;
};

const hash = (value: string): number => {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
};

export function resolveNpcRoutine(input: NpcRoutineInput): NpcRoutinePlan {
  const offset = hash(input.id) % 3;
  const hour = (input.hourUtc + offset) % 24;
  const weekend = input.dayOfWeekUtc === 0 || input.dayOfWeekUtc === 6;
  const category = input.category.toLowerCase();
  const home = input.homeDistrict || "central";
  const work = input.workDistrict || home;

  if (hour < 6 || hour >= 23) {
    return { activity: "sleep", district: home, mood: "repos", energyDelta: 14, income: 0, description: "Rentre chez lui et récupère." };
  }
  if (category === "authority") {
    if (hour < 8) return { activity: "briefing", district: work, mood: "concentré", energyDelta: -2, income: 45, description: "Participe au briefing de service." };
    if (hour < 19) return { activity: "patrol", district: home, mood: "vigilant", energyDelta: -7, income: 110, description: "Effectue une patrouille et surveille le quartier." };
    return { activity: "reporting", district: work, mood: "attentif", energyDelta: -3, income: 55, description: "Rédige et transmet ses rapports." };
  }
  if (category === "underworld") {
    if (hour < 10) return { activity: "sleep", district: home, mood: "repos", energyDelta: 12, income: 0, description: "Récupère après ses activités nocturnes." };
    if (hour < 15) return { activity: "networking", district: work, mood: "méfiant", energyDelta: -3, income: 65, description: "Rencontre ses contacts et entretient son réseau." };
    if (hour < 20) return { activity: "market", district: work, mood: "calculateur", energyDelta: -6, income: 125, description: "Gère ses affaires et ses échanges." };
    return { activity: "night_work", district: work, mood: "alerte", energyDelta: -8, income: 180, description: "Travaille sur ses activités nocturnes." };
  }
  if (category === "business" || category === "corporate") {
    if (hour < 8) return { activity: "commute", district: work, mood: "pressé", energyDelta: -2, income: 0, description: "Se rend à son lieu de travail." };
    if (hour < 18 && !weekend) return { activity: "work", district: work, mood: "professionnel", energyDelta: -7, income: 260, description: "Travaille et gère ses affaires." };
    if (hour < 21) return { activity: "networking", district: "financial-district", mood: "sociable", energyDelta: -3, income: 90, description: "Développe son réseau professionnel." };
    return { activity: "leisure", district: "downtown", mood: "détendu", energyDelta: 5, income: 0, description: "Profite de son temps libre." };
  }
  if (category === "media") {
    if (hour >= 8 && hour < 18 && !weekend) return { activity: "investigation", district: work, mood: "curieux", energyDelta: -6, income: 155, description: "Recherche et vérifie des informations." };
    if (hour >= 18 && hour < 22) return { activity: "social", district: "downtown", mood: "sociable", energyDelta: 3, income: 25, description: "Rencontre ses sources et ses contacts." };
  }
  if (category === "cyber") {
    if ((hour >= 17 || hour < 3) && !weekend) return { activity: "research", district: work, mood: "concentré", energyDelta: -6, income: 175, description: "Mène ses recherches techniques." };
    if (hour >= 10 && hour < 16) return { activity: "errands", district: home, mood: "calme", energyDelta: -2, income: 30, description: "Effectue ses démarches quotidiennes." };
  }
  if (hour >= 8 && hour < 17 && !weekend) {
    return { activity: "work", district: work, mood: "occupé", energyDelta: -6, income: 80, description: "Effectue son activité professionnelle." };
  }
  if (hour >= 17 && hour < 22) {
    return { activity: "leisure", district: "downtown", mood: "détendu", energyDelta: 4, income: 0, description: "Passe du temps dans les lieux de vie du quartier." };
  }
  return { activity: "home", district: home, mood: "tranquille", energyDelta: 8, income: 0, description: "Reste chez lui et s'occupe de ses affaires personnelles." };
}
