export interface MatchCandidate {
  id: string;
  label: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  classTrack?: string | null;
  meta?: string;
}

export interface ParsedCsvRow {
  rowIndex: number;
  rawSummary: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  classTrack: string | null;
  amountCents: number | null;
}

export type MatchConfidence = "exact" | "fuzzy" | "ambiguous" | "unmatched";

export interface RowMatchResult {
  row: ParsedCsvRow;
  confidence: MatchConfidence;
  matchedCandidateId: string | null;
  candidates: {
    candidate: MatchCandidate;
    reason: string;
    distance: number;
  }[];
  note: string;
}

export function normalizeNameToken(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

export function splitNormalizedWords(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** Damerau-Levenshtein distance (adjacent transpositions like "ie" <-> "ei" cost 1). */
export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i]![0] = i;
  for (let j = 0; j <= lb; j++) dp[0]![j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1);
      }
      dp[i]![j] = best;
    }
  }
  return dp[la]![lb]!;
}

function normalizeHeader(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function parseAmountToCents(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw >= 0 ? Math.round(raw * 100) : null;
  }
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[€$£\s\u00a0]/g, "")
    .replace(",", ".")
    .trim();
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

function parseDelimitedText(text: string): Record<string, unknown>[] {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const sample = lines[0]!;
  const counts = [
    { sep: ";", n: (sample.match(/;/g) ?? []).length },
    { sep: ",", n: (sample.match(/,/g) ?? []).length },
    { sep: "\t", n: (sample.match(/\t/g) ?? []).length },
  ].sort((a, b) => b.n - a.n);
  const sep = counts[0]!.n > 0 ? counts[0]!.sep : ",";

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCells = splitLine(lines[0]!);
  const looksLikeHeader = firstCells.some((c) =>
    /^(nom|prenom|prénom|first|last|mail|email|e-mail|courriel|classe|filiere|filière|eleve|élève|etudiant|étudiant|participant|acheteur|payeur|montant|tarif|prix)/i.test(
      c.trim(),
    ),
  );

  const headers = looksLikeHeader
    ? firstCells.map((h, idx) => h || `col_${idx + 1}`)
    : firstCells.map((_, idx) =>
        firstCells.length >= 2 && idx === 0 ? "prenom" : idx === 1 ? "nom" : `col_${idx + 1}`,
      );

  const startIdx = looksLikeHeader ? 1 : 0;
  const rows: Record<string, unknown>[] = [];
  for (let r = startIdx; r < lines.length; r++) {
    const vals = splitLine(lines[r]!);
    if (vals.every((v) => !v.trim())) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? "";
    });
    rows.push(obj);
  }
  return rows;
}

export async function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName = "import.csv",
): Promise<ParsedCsvRow[]> {
  let rawObjects: Record<string, unknown>[] = [];
  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith(".csv") || lowerName.endsWith(".txt") || lowerName.endsWith(".tsv")) {
    let decoded = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    if (decoded.includes("\uFFFD")) {
      decoded = new TextDecoder("windows-1252").decode(buffer);
    }
    rawObjects = parseDelimitedText(decoded);
  } else {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(buffer, { type: "array", codepage: 65001 });
    for (const sheetName of wb.SheetNames) {
      const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]!, {
        defval: "",
      });
      rawObjects.push(...sheetRows);
    }
  }

  return extractRowsFromObjects(rawObjects);
}

export function extractRowsFromObjects(rawObjects: Record<string, unknown>[]): ParsedCsvRow[] {
  const parsed: ParsedCsvRow[] = [];

  rawObjects.forEach((row, idx) => {
    let email: string | null = null;
    let firstName: string | null = null;
    let lastName: string | null = null;
    let fullName: string | null = null;
    let classTrack: string | null = null;
    let amountCents: number | null = null;

    const entries = Object.entries(row).map(([k, v]) => ({
      rawKey: k,
      key: normalizeHeader(k),
      val: typeof v === "string" ? v.trim() : v != null ? String(v).trim() : "",
      rawVal: v,
    }));

    const hasFirstCol = entries.some((e) =>
      /\b(prenom|first name|firstname|given name)\b/.test(e.key),
    );

    for (const e of entries) {
      if (!e.val) continue;

      if (
        !email &&
        (/\b(mail|email|e mail|courriel)\b/.test(e.key) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.val))
      ) {
        if (e.val.includes("@")) {
          email = e.val.toLowerCase();
          continue;
        }
      }

      if (!firstName && /\b(prenom|first name|firstname|given name)\b/.test(e.key)) {
        firstName = e.val;
        continue;
      }

      if (
        !fullName &&
        /\b(nom complet|full name|fullname|participant|eleve|etudiant|acheteur|payeur|beneficiaire|titulaire)\b/.test(
          e.key,
        )
      ) {
        fullName = e.val;
        continue;
      }

      if (/\b(nom| nom de famille|last name|lastname|surname|family name)\b/.test(` ${e.key} `)) {
        if (hasFirstCol && !lastName) {
          lastName = e.val;
        } else if (!hasFirstCol && !fullName) {
          fullName = e.val;
        }
        continue;
      }

      if (!classTrack && /\b(classe|filiere|track|promo|division)\b/.test(e.key)) {
        classTrack = e.val;
        continue;
      }

      if (
        amountCents == null &&
        /\b(montant|prix|price|amount|tarif|total|somme|paye)\b/.test(e.key)
      ) {
        amountCents = parseAmountToCents(e.rawVal);
      }
    }

    // Fallback: single unnamed/custom column with a person's name
    if (!email && !firstName && !lastName && !fullName) {
      const textValues = entries
        .map((e) => e.val)
        .filter((v) => v.length >= 2 && /[A-Za-zÀ-ÿ]/.test(v));
      if (textValues.length === 1) {
        fullName = textValues[0]!;
      } else if (textValues.length >= 2) {
        firstName = textValues[0]!;
        lastName = textValues[1]!;
      }
    }

    if (!email && !firstName && !lastName && !fullName) return;

    const summaryParts = [
      firstName && lastName ? `${firstName} ${lastName}` : (fullName ?? firstName ?? lastName),
      email ? `<${email}>` : null,
      classTrack ? `[${classTrack}]` : null,
    ].filter(Boolean);

    parsed.push({
      rowIndex: idx + 1,
      rawSummary: summaryParts.join(" ") || `Ligne ${idx + 1}`,
      email,
      firstName,
      lastName,
      fullName,
      classTrack,
      amountCents,
    });
  });

  return parsed;
}

interface PairAttempt {
  fn: string;
  ln: string;
  fnWords: string[];
}

function buildNamePairs(row: ParsedCsvRow): { pairs: PairAttempt[]; singleToken: string | null } {
  if (row.firstName && row.lastName) {
    const fn = normalizeNameToken(row.firstName);
    const ln = normalizeNameToken(row.lastName);
    const fnWords = splitNormalizedWords(row.firstName);
    const lnWords = splitNormalizedWords(row.lastName);
    const pairs: PairAttempt[] = [];
    if (fn && ln) {
      pairs.push({ fn, ln, fnWords });
      if (fn !== ln) pairs.push({ fn: ln, ln: fn, fnWords: lnWords });
    }
    return { pairs, singleToken: fn || ln || null };
  }

  const combined = row.fullName ?? row.firstName ?? row.lastName ?? "";
  const words = splitNormalizedWords(combined);
  if (words.length === 0) return { pairs: [], singleToken: null };
  if (words.length === 1) return { pairs: [], singleToken: words[0]! };

  const pairs: PairAttempt[] = [];
  const seen = new Set<string>();
  for (let split = 1; split < words.length; split++) {
    const leftWords = words.slice(0, split);
    const rightWords = words.slice(split);
    const left = leftWords.join("");
    const right = rightWords.join("");

    const k1 = `${left}|${right}`;
    if (!seen.has(k1)) {
      seen.add(k1);
      pairs.push({ fn: left, ln: right, fnWords: leftWords });
    }
    const k2 = `${right}|${left}`;
    if (!seen.has(k2)) {
      seen.add(k2);
      pairs.push({ fn: right, ln: left, fnWords: rightWords });
    }
  }
  return { pairs, singleToken: null };
}

function normalizeClass(track: string | null | undefined): string {
  return (track ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isCompoundFirstNameMatch(attemptFnWords: string[], candFirstRaw: string): boolean {
  const candWords = splitNormalizedWords(candFirstRaw);
  if (attemptFnWords.length === 1 && candWords.length >= 2) {
    return attemptFnWords[0]!.length >= 3 && attemptFnWords[0] === candWords[0];
  }
  if (candWords.length === 1 && attemptFnWords.length >= 2) {
    return candWords[0]!.length >= 3 && candWords[0] === attemptFnWords[0];
  }
  return false;
}

export function matchRowsToCandidates(
  rows: ParsedCsvRow[],
  candidates: MatchCandidate[],
): RowMatchResult[] {
  const indexed = candidates.map((c) => ({
    c,
    fn: normalizeNameToken(c.firstName),
    ln: normalizeNameToken(c.lastName),
    email: c.email?.trim().toLowerCase() ?? "",
    cls: normalizeClass(c.classTrack),
  }));

  return rows.map((row): RowMatchResult => {
    const rowCls = normalizeClass(row.classTrack);

    // 1. Exact email match
    if (row.email) {
      const emailHits = indexed.filter((x) => x.email && x.email === row.email);
      if (emailHits.length === 1) {
        const hit = emailHits[0]!;
        return {
          row,
          confidence: "exact",
          matchedCandidateId: hit.c.id,
          candidates: [{ candidate: hit.c, reason: "Email exact", distance: 0 }],
          note: "Email exact",
        };
      }
      if (emailHits.length > 1) {
        return {
          row,
          confidence: "ambiguous",
          matchedCandidateId: null,
          candidates: emailHits.map((h) => ({
            candidate: h.c,
            reason: "Même adresse email",
            distance: 0,
          })),
          note: "Plusieurs comptes partagent cet email — sélection manuelle requise",
        };
      }
    }

    const { pairs, singleToken } = buildNamePairs(row);

    // 2. Single-token row (e.g. only surname "Fernandez" or only first name "Emma") -> NEVER auto-match!
    if (pairs.length === 0 && singleToken) {
      const partialHits = indexed.filter(
        (x) =>
          x.ln === singleToken ||
          x.fn === singleToken ||
          (singleToken.length >= 4 &&
            (damerauLevenshtein(x.ln, singleToken) <= 1 ||
              damerauLevenshtein(x.fn, singleToken) <= 1)),
      );
      if (partialHits.length > 0) {
        return {
          row,
          confidence: "ambiguous",
          matchedCandidateId: null,
          candidates: partialHits.map((h) => ({
            candidate: h.c,
            reason: "Prénom ou nom seul (incomplet)",
            distance: 1,
          })),
          note: "Un seul nom/prénom fourni — choisis l'élève exact pour éviter toute confusion",
        };
      }
      return {
        row,
        confidence: "unmatched",
        matchedCandidateId: null,
        candidates: [],
        note: "Aucun élève correspondant trouvé",
      };
    }

    // 3. Score all candidates across `(fn, ln)` / `(ln, fn)` attempts
    const exactHits: { c: MatchCandidate; clsMatch: boolean }[] = [];
    const fuzzyHits: { c: MatchCandidate; dist: number; reason: string; clsMatch: boolean }[] = [];
    const surnameOrFirstOnlyCollisions: { c: MatchCandidate; reason: string }[] = [];

    for (const item of indexed) {
      if (!item.fn || !item.ln) continue;

      let bestDist = Infinity;
      let bestReason = "";
      let isExact = false;
      let hasHalfExact = false;

      for (const p of pairs) {
        if (p.fn === item.fn && p.ln === item.ln) {
          isExact = true;
          bestDist = 0;
          bestReason = "Nom et prénom exacts";
          break;
        }

        const dFn = damerauLevenshtein(p.fn, item.fn);
        const dLn = damerauLevenshtein(p.ln, item.ln);

        // Compound first name like "Lily Agaesse" <-> "Lily-Rose AGAËSSE"
        if (dLn <= 1 && isCompoundFirstNameMatch(p.fnWords, item.c.firstName)) {
          const d = 1 + dLn;
          if (d < bestDist) {
            bestDist = d;
            bestReason = dLn === 0 ? "Prénom composé raccourci" : "Prénom composé + 1 lettre";
          }
        }

        // Strict per-part typo check: BOTH parts must match closely (never surname alone!)
        const maxPartDist = p.fn.length >= 3 && p.ln.length >= 3 ? 1 : 0;
        if (dFn <= maxPartDist && dLn <= maxPartDist && dFn + dLn <= 2 && dFn + dLn > 0) {
          const total = dFn + dLn;
          if (total < bestDist) {
            bestDist = total;
            bestReason = total === 1 ? "1 lettre d'écart" : "1 lettre sur prénom et nom";
          }
        }

        // Track homonym/sibling partial collisions (e.g. exact surname "FERNANDEZ" or "CHARRY" when nobody matches full name)
        if ((dLn === 0 && p.ln.length >= 3) || (dFn === 0 && p.fn.length >= 4 && dLn <= 2)) {
          hasHalfExact = true;
        }
      }

      const clsMatch = Boolean(rowCls && item.cls && rowCls === item.cls);
      if (isExact) {
        exactHits.push({ c: item.c, clsMatch });
      } else if (bestDist <= 2) {
        fuzzyHits.push({ c: item.c, dist: bestDist, reason: bestReason, clsMatch });
      } else if (hasHalfExact) {
        surnameOrFirstOnlyCollisions.push({
          c: item.c,
          reason: "Même nom de famille (prénom différent)",
        });
      }
    }

    // Exact match resolution
    if (exactHits.length === 1) {
      return {
        row,
        confidence: "exact",
        matchedCandidateId: exactHits[0]!.c.id,
        candidates: [{ candidate: exactHits[0]!.c, reason: "Nom et prénom exacts", distance: 0 }],
        note: "Correspondance exacte",
      };
    }

    if (exactHits.length > 1) {
      const byClass = rowCls ? exactHits.filter((h) => h.clsMatch) : [];
      if (byClass.length === 1) {
        return {
          row,
          confidence: "exact",
          matchedCandidateId: byClass[0]!.c.id,
          candidates: exactHits.map((h) => ({
            candidate: h.c,
            reason: "Homonyme départagé par la classe",
            distance: 0,
          })),
          note: "Homonyme départagé par la classe",
        };
      }
      return {
        row,
        confidence: "ambiguous",
        matchedCandidateId: null,
        candidates: exactHits.map((h) => ({
          candidate: h.c,
          reason: "Homonyme exact",
          distance: 0,
        })),
        note: "Homonymes détectés — choisis l'élève exact",
      };
    }

    // Fuzzy match resolution
    fuzzyHits.sort((a, b) => a.dist - b.dist || Number(b.clsMatch) - Number(a.clsMatch));
    if (fuzzyHits.length === 1) {
      const only = fuzzyHits[0]!;
      return {
        row,
        confidence: "fuzzy",
        matchedCandidateId: only.c.id,
        candidates: [
          { candidate: only.c, reason: only.reason, distance: only.dist },
          ...surnameOrFirstOnlyCollisions.map((s) => ({
            candidate: s.c,
            reason: s.reason,
            distance: 3,
          })),
        ],
        note: `${only.reason} → vérifie le nom`,
      };
    }

    if (fuzzyHits.length > 1) {
      return {
        row,
        confidence: "ambiguous",
        matchedCandidateId: null,
        candidates: fuzzyHits.map((f) => ({ candidate: f.c, reason: f.reason, distance: f.dist })),
        note: `${fuzzyHits.length} élèves proches trouvés — sélection manuelle requise`,
      };
    }

    // If someone shared an exact surname with existing student(s) (e.g. sibling or nickname "Juju Fernandez") -> flag ambiguous instead of silently dropping!
    if (surnameOrFirstOnlyCollisions.length > 0) {
      return {
        row,
        confidence: "ambiguous",
        matchedCandidateId: null,
        candidates: surnameOrFirstOnlyCollisions.map((s) => ({
          candidate: s.c,
          reason: s.reason,
          distance: 3,
        })),
        note: "Nom de famille reconnu mais prénom différent — vérifie de quel élève il s'agit",
      };
    }

    return {
      row,
      confidence: "unmatched",
      matchedCandidateId: null,
      candidates: [],
      note: "Aucune correspondance trouvée",
    };
  });
}
