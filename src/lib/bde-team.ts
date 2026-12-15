export interface BdeMember {
  fullName: string;
  firstName: string;
  lastName: string;
  classTrack: string;
  role: string;
  isAdmin: boolean;
}

/**
 * Membres officiels du Bureau BDE Stanislas Cannes 2026–2027.
 * Seul has_role vérifie les droits d’administration enregistrés dans user_roles.
 */
export const BDE_MEMBERS_26_27: BdeMember[] = [
  {
    fullName: "Juan Ignacio Ramos",
    firstName: "Juan Ignacio",
    lastName: "Ramos",
    classTrack: "MPSI",
    role: "Bureau BDE · Site & Outils",
    isAdmin: true,
  },
  {
    fullName: "Lily-Rose Agaësse",
    firstName: "Lily-Rose",
    lastName: "Agaësse",
    classTrack: "MPSI",
    role: "Communication & Réseaux",
    isAdmin: true,
  },
  {
    fullName: "Clémence Betron",
    firstName: "Clémence",
    lastName: "Betron",
    classTrack: "ECG",
    role: "Présidente BDE",
    isAdmin: true,
  },
  {
    fullName: "Ambre Riccini Clerc",
    firstName: "Ambre",
    lastName: "Riccini Clerc",
    classTrack: "ECG",
    role: "Trésorière",
    isAdmin: true,
  },
  {
    fullName: "Martin Besse",
    firstName: "Martin",
    lastName: "Besse",
    classTrack: "BL1",
    role: "Bureau BDE",
    isAdmin: true,
  },
  {
    fullName: "Ilana Interligator",
    firstName: "Ilana",
    lastName: "Interligator",
    classTrack: "BL1",
    role: "Bureau BDE",
    isAdmin: true,
  },
  {
    fullName: "George Malynovskyy",
    firstName: "George",
    lastName: "Malynovskyy",
    classTrack: "STS-1-MCO",
    role: "Bureau BDE",
    isAdmin: true,
  },
  {
    fullName: "Sacha Naquet",
    firstName: "Sacha",
    lastName: "Naquet",
    classTrack: "STS-1-MCO",
    role: "Maître des sports",
    isAdmin: true,
  },
];

export function isBdeAdminMember(firstName?: string | null, lastName?: string | null): boolean {
  if (!firstName || !lastName) return false;
  const nf = firstName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  const nl = lastName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

  // Juan Ignacio Ramos (me) - MPSI
  if ((nf.includes("juan") || nf.includes("ignacio")) && nl.includes("ramos")) return true;
  if ((nl.includes("juan") || nl.includes("ignacio")) && nf.includes("ramos")) return true;

  // Lily-Rose Agaësse - MPSI
  if (nf.includes("lily") && nl.includes("agaesse")) return true;
  if (nl.includes("lily") && nf.includes("agaesse")) return true;

  // Clem (Clémence Betron) - ECG
  if ((nf.includes("clem") || nf.includes("clemence")) && nl.includes("betron")) return true;
  if ((nl.includes("clem") || nl.includes("clemence")) && nf.includes("betron")) return true;

  // Ambre (Ambre Riccini Clerc) - ECG
  if (nf.includes("ambre") && (nl.includes("riccini") || nl.includes("clerc"))) return true;
  if (nl.includes("ambre") && (nf.includes("riccini") || nf.includes("clerc"))) return true;

  // Martin (Martin Besse) - BL1
  if (nf.includes("martin") && nl.includes("besse")) return true;
  if (nl.includes("martin") && nf.includes("besse")) return true;

  // Ilana (Ilana Interligator / Ilana Idoménée) - BL1
  if (nf.includes("ilana") && (nl.includes("interligator") || nl.includes("idomenee"))) return true;
  if (nl.includes("ilana") && (nf.includes("interligator") || nf.includes("idomenee"))) return true;

  // George (George Malynovskyy) - STS-1-MCO
  if (nf.includes("george") && nl.includes("malynovskyy")) return true;
  if (nl.includes("george") && nf.includes("malynovskyy")) return true;

  // Sacha (Sacha Naquet) - STS-1-MCO
  if (nf.includes("sacha") && nl.includes("naquet")) return true;
  if (nl.includes("sacha") && nf.includes("naquet")) return true;

  return false;
}
