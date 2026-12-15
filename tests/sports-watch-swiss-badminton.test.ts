import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  collectSwissBadmintonCandidates,
  verifySwissBadmintonProfile,
} from "@/lib/sports-watch/swiss-badminton-collector";
import { readSwissBadmintonDiscipline } from "@/lib/sports-watch/swiss-badminton-discipline";

const SWISS_BADMINTON_PROFILE_URL =
  "https://sb.tournamentsoftware.com/player-profile/E4A0E261-0D72-4F64-AA20-CF9AAB291A68";
const SWISS_BADMINTON_PLAYER_ID = "206063";
const athlete = {
  id: "antoine-majeux",
  name: "Antoine Majeux",
  sport: "Badminton",
  club: "BC Bulle",
};

const profileUuid = "E4A0E261-0D72-4F64-AA20-CF9AAB291A68";
const profile = {
  profileUrl: SWISS_BADMINTON_PROFILE_URL,
  profileUuid,
  playerId: SWISS_BADMINTON_PLAYER_ID,
  name: athlete.name,
  club: athlete.club,
};
const yannAthlete = {
  id: "yann-tercier",
  name: "Yann Tercier",
  sport: "Badminton",
  club: "BC Bulle",
};
const yannProfile = {
  profileUrl: "https://sb.tournamentsoftware.com/player-profile/7DA26209-9CBE-4FB0-AEC3-7890AFE5ACB5",
  profileUuid: "7DA26209-9CBE-4FB0-AEC3-7890AFE5ACB5",
  playerId: "127071",
  name: yannAthlete.name,
  club: yannAthlete.club,
};
const tournamentId = "B2E4D29A-5E0D-4935-B2B3-3A5DD226E8C4";
const yverdonTournamentId = "84F877FD-8EF9-4433-9046-23D92C34FCF7";
const realProfileOwnerFixture = readFileSync(
  new URL("./fixtures/swiss-badminton-profile-owner.html", import.meta.url),
  "utf8",
);
const doubleHommesFixture = readFileSync(
  new URL("./fixtures/swiss-badminton-double-hommes-1.html", import.meta.url),
  "utf8",
);
const mixte2Fixture = readFileSync(
  new URL("./fixtures/swiss-badminton-mixte-2.html", import.meta.url),
  "utf8",
);

type FixtureMember = { name: string; id: string };

const matchHtml = ({
  date = "25.10.2026",
  stage = "Ronde van 16",
  teams = [
    [{ name: "Matteo Marmillod", id: "118994" }],
    [{ name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID }],
  ] as [FixtureMember[], FixtureMember[]],
  winnerTeamIndex = 1,
  scores = [["15", "13"], ["9", "15"], ["15", "17"]],
  includeH2h = true,
}: {
  date?: string;
  stage?: string;
  teams?: [FixtureMember[], FixtureMember[]];
  winnerTeamIndex?: 0 | 1;
  scores?: string[][];
  includeH2h?: boolean;
} = {}) => `
  <div class="match">
    <div class="match__header">
      <ul class="match__header-title"><li><span class="nav-link__value">${stage}</span></li></ul>
    </div>
    <div class="match__body">
      <div class="match__row-wrapper">
        ${teams.map((team, teamIndex) => `
          <div class="match__row ${winnerTeamIndex === teamIndex ? "has-won" : ""}">
            ${team.map((player, playerIndex) =>
              `<a href="/sport/player.aspx?id=${tournamentId}&amp;player=${teamIndex + 1}${playerIndex + 1}">${player.name}</a>`)
              .join("")}
          </div>
        `).join("")}
      </div>
      <div class="match__result">
        ${scores.map(([first, second]) =>
          `<ul class="points"><li>${first}</li><li>${second}</li></ul>`).join("")}
      </div>
      ${includeH2h ? `
        <a href="/head-2-head?OrganizationCode=official&amp;${
          teams.flatMap((team, teamIndex) =>
            team.map((player, playerIndex) =>
              `T${teamIndex + 1}P${playerIndex + 1}MemberID=${player.id}`)).join("&amp;")
        }">H2H</a>
      ` : ""}
    </div>
    <div class="match__footer"><span>${date}</span></div>
  </div>
`;

const eventHtml = (
  code: string,
  draw: number,
  match: string,
  explicitRanking = "",
  officialTournamentId = tournamentId,
) => `
  <h4 class="module-divider"><span>Konkurrenz: ${code}</span></h4>
  <h5 class="module-divider"><a href="/sport/draw.aspx?id=${officialTournamentId}&amp;draw=${draw}">${code}</a></h5>
  ${match}
  <p>${explicitRanking}</p>
`;

const drawHtml = (
  draw: number,
  matches: string,
  officialTournamentId = yverdonTournamentId,
) => `
  <h5 class="module-divider">
    <a href="/sport/draw.aspx?id=${officialTournamentId}&amp;draw=${draw}">Tableau ${draw}</a>
  </h5>
  ${matches}
`;

const eventWithDrawsHtml = (code: string, draws: string) => `
  <h4 class="module-divider"><span>Konkurrenz: ${code}</span></h4>
  ${draws}
`;

const tournamentHtml = (
  events: string,
  title = "Neuch'Cup 2026",
  officialTournamentId = tournamentId,
) => `
  <h4 class="media__title media__title--medium">
    <a href="/sport/tournament?id=${officialTournamentId}" title="${title}">${title}</a>
  </h4>
  ${events}
`;

const profileHtml = (
  tournaments: string,
  identity = {
    profileUuid,
    name: athlete.name,
    playerId: SWISS_BADMINTON_PLAYER_ID,
    club: athlete.club,
  },
) => `
  <html>
    <body data-profile="${identity.profileUuid}">
      <h2>${identity.name} (${identity.playerId})</h2>
      <a href="/association/group/official">${identity.club}</a>
      <h3>Turniere</h3>
      ${tournaments}
    </body>
  </html>
`;

const collect = (html: string, now = "2026-10-26T10:00:00.000Z") =>
  collectSwissBadmintonCandidates(athlete, {
    profile,
    dependencies: {
      fetch: vi.fn<typeof fetch>().mockResolvedValue(new Response(html, {
        status: 200,
        headers: { "content-type": "text/html" },
      })),
      now: () => new Date(now),
    },
  });

const collectYann = (html: string, now = "2026-12-06T10:00:00.000Z") =>
  collectSwissBadmintonCandidates(yannAthlete, {
    profile: yannProfile,
    dependencies: {
      fetch: vi.fn<typeof fetch>().mockResolvedValue(new Response(html, {
        status: 200,
        headers: { "content-type": "text/html" },
      })),
      now: () => new Date(now),
    },
  });

describe("Swiss Badminton sports watch collector", () => {
  it.each([
    ["HE U19", "simple"],
    ["DE U17", "simple"],
    ["HD U19", "double"],
    ["DD U15", "double"],
    ["XD U13", "mixte"],
    ["HE-U11", "simple"],
    ["DD / U9", "double"],
    ["XD — Série 2", "mixte"],
    ["HD: U19 A", "double"],
    ["DE élite", "simple"],
    ["DD - actif", "double"],
    ["XD / Aktiv", "mixte"],
    ["Simple Hommes U17", "simple"],
    ["Double Dames - U15", "double"],
    ["Double Mixte / U13", "mixte"],
  ] as const)("recognizes the official discipline label %s", (label, expected) => {
    expect(readSwissBadmintonDiscipline(label)).toBe(expected);
  });

  it.each([
    "HDU19 inconnu",
    "HE loisirs",
    "Double arbitre U17",
    "XD U21",
  ])("rejects an unsupported or ambiguous discipline label %s", (label) => {
    expect(readSwissBadmintonDiscipline(label)).toBeNull();
  });

  it("reads the profile owner identity without confusing match participants", async () => {
    const dependencies = {
      fetch: vi.fn<typeof fetch>().mockImplementation(
        async () => new Response(realProfileOwnerFixture, { status: 200 }),
      ),
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    };

    await expect(verifySwissBadmintonProfile(athlete, {
      profileUrl: SWISS_BADMINTON_PROFILE_URL,
      playerId: SWISS_BADMINTON_PLAYER_ID,
      dependencies,
    })).resolves.toMatchObject({
      officialIdentity: {
        name: "Antoine Majeux",
        playerId: SWISS_BADMINTON_PLAYER_ID,
        club: "BC Bulle",
      },
    });

    await expect(verifySwissBadmintonProfile(athlete, {
      profileUrl: SWISS_BADMINTON_PROFILE_URL,
      playerId: "202582",
      dependencies,
    })).rejects.toThrow("ne concorde pas avec le profil officiel");
  });

  it("orients a simple score from Antoine's certain second position", async () => {
    const html = profileHtml(tournamentHtml(eventHtml(
      "SM1",
      1,
      matchHtml(),
      "Classement final : 7e",
    )));
    const result = await collect(html);

    expect(result).toMatchObject({ scannedCount: 1, recentCount: 1 });
    expect(result.candidates[0]).toMatchObject({
      sourceKey: "swiss-badminton",
      sourceUrl: SWISS_BADMINTON_PROFILE_URL,
      articleUrl: `https://sb.tournamentsoftware.com/sport/draw.aspx?id=${tournamentId}&draw=1`,
      title: "Neuch'Cup 2026 — SM1",
      eventDateFrom: "2026-10-25",
      resultKind: "individual_result",
      attributionStatus: "matched",
    });
    expect(result.candidates[0].excerpt).toContain(
      "Ordre officiel : Matteo Marmillod puis Antoine Majeux.",
    );
    expect(result.candidates[0].excerpt).toContain("Vainqueur explicite : Antoine Majeux.");
    expect(result.candidates[0].excerpt).toContain(
      "Scores dans l’ordre officiel : 15-13, 9-15, 15-17.",
    );
    expect(result.candidates[0].excerpt).toContain(
      "Score du point de vue d’Antoine Majeux : 13-15, 15-9, 17-15.",
    );
    expect(result.candidates[0].excerpt).toContain(
      "Classement final explicitement indiqué : 7e.",
    );
  });

  it("keeps partner, opponents, winning team and team-oriented scores for doubles", async () => {
    const doubles = matchHtml({
      date: "24.10.2026",
      teams: [
        [
          { name: "Daniel Günter", id: "97725" },
          { name: "Ethan Roth", id: "202288" },
        ],
        [
          { name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID },
          { name: "Max Pasquier", id: "202582" },
        ],
      ],
      winnerTeamIndex: 1,
      scores: [["15", "9"], ["8", "15"], ["8", "15"]],
    });

    const result = await collect(profileHtml(tournamentHtml(eventHtml("DM2", 9, doubles))));

    expect(result.candidates[0].resultKind).toBe("collective_result");
    expect(result.candidates[0].excerpt).toContain(
      "Équipe d’Antoine Majeux : Antoine Majeux et Max Pasquier.",
    );
    expect(result.candidates[0].excerpt).toContain("Partenaire d’Antoine Majeux : Max Pasquier.");
    expect(result.candidates[0].excerpt).toContain("Adversaires : Daniel Günter et Ethan Roth.");
    expect(result.candidates[0].excerpt).toContain(
      "Équipe gagnante explicite : Antoine Majeux et Max Pasquier.",
    );
    expect(result.candidates[0].excerpt).toContain(
      "Scores du point de vue de l’équipe d’Antoine Majeux : 9-15, 15-8, 15-8.",
    );
    expect(result.candidates[0].excerpt).not.toContain("Vainqueur explicite : Antoine Majeux.");
  });

  it("collects all three HD U19 matches without weakening team identity proofs", async () => {
    const matches = [
      matchHtml({
        date: "13.12.2026",
        stage: "Ronde van 16",
        teams: [
          [
            { name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID },
            { name: "Partenaire U19", id: "300001" },
          ],
          [
            { name: "Adversaire Un", id: "300002" },
            { name: "Adversaire Deux", id: "300003" },
          ],
        ],
        winnerTeamIndex: 0,
        scores: [["21", "17"], ["21", "18"]],
      }),
      matchHtml({
        date: "13.12.2026",
        stage: "Kwartfinale",
        teams: [
          [
            { name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID },
            { name: "Partenaire U19", id: "300001" },
          ],
          [
            { name: "Adversaire Trois", id: "300004" },
            { name: "Adversaire Quatre", id: "300005" },
          ],
        ],
        winnerTeamIndex: 0,
        scores: [["21", "19"], ["21", "15"]],
      }),
      matchHtml({
        date: "14.12.2026",
        stage: "Halve finale",
        teams: [
          [
            { name: "Adversaire Cinq", id: "300006" },
            { name: "Adversaire Six", id: "300007" },
          ],
          [
            { name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID },
            { name: "Partenaire U19", id: "300001" },
          ],
        ],
        winnerTeamIndex: 0,
        scores: [["21", "16"], ["21", "18"]],
      }),
    ].join("");
    const result = await collect(
      profileHtml(tournamentHtml(eventHtml("HD U19", 18, matches))),
      "2026-12-15T10:00:00.000Z",
    );

    expect(result).toMatchObject({ scannedCount: 3, recentCount: 3 });
    expect(result.observations).toBeUndefined();
    expect(result.candidates).toHaveLength(3);
    expect(result.candidates.every((candidate) =>
      candidate.title.endsWith("— HD U19")
      && candidate.resultKind === "collective_result"
      && candidate.articleUrl.endsWith(`id=${tournamentId}&draw=18`)
      && candidate.excerpt.includes("Partenaire d’Antoine Majeux : Partenaire U19.")
      && candidate.attributionEvidence.includes(
        "Équipe et position confirmées dans le match par l’identifiant membre 206063.",
      ))).toBe(true);
  });

  it("reads the real Double Hommes 1 label without weakening identity checks", async () => {
    const result = await collect(doubleHommesFixture, "2026-11-01T10:00:00.000Z");

    expect(result).toMatchObject({
      scannedCount: 1,
      recentCount: 1,
    });
    expect(result.observations).toBeUndefined();
    expect(result.candidates[0]).toMatchObject({
      articleUrl: "https://sb.tournamentsoftware.com/sport/draw.aspx?id=4F95D606-A2F3-43CC-9A22-DB82450789D0&draw=11",
      title: "Championnats fribourgeois / Freiburger Badminton Meisterschaften — Double Hommes 1",
      eventDateFrom: "2026-10-31",
      resultKind: "collective_result",
    });
    expect(result.candidates[0].excerpt).toContain("Double Hommes 1 (double) — Ronde 1.");
    expect(result.candidates[0].excerpt).toContain("Partenaire d’Antoine Majeux : Maël FELLAY.");
    expect(result.candidates[0].excerpt).toContain("Adversaires : Simon ENKERLI et Roman TREPP.");
    expect(result.candidates[0].excerpt).toContain("Scores du point de vue de l’équipe d’Antoine Majeux : 7-15, 4-15.");
    expect(result.candidates[0].attributionEvidence).toContain(
      "Équipe et position confirmées dans le match par l’identifiant membre 206063.",
    );
  });

  it("reads Antoine's two Yverdon HE matches from official draw 116", async () => {
    const matches = [
      matchHtml({
        date: "05.12.2026",
        stage: "Ronde 1",
        teams: [
          [{ name: "Antoine Majeux", id: "206063" }],
          [{ name: "Eloi Zürcher", id: "401991" }],
        ],
        winnerTeamIndex: 0,
        scores: [["15", "8"], ["15", "8"]],
      }),
      matchHtml({
        date: "05.12.2026",
        stage: "Ronde 2",
        teams: [
          [{ name: "Bruno Montandon", id: "121458" }],
          [{ name: "Antoine Majeux", id: "206063" }],
        ],
        winnerTeamIndex: 0,
        scores: [["15", "12"], ["15", "11"]],
      }),
    ].join("");
    const html = profileHtml(tournamentHtml(
      eventHtml("HE - Serie 2", 116, matches, "", yverdonTournamentId),
      "RT - Tournoi d'Yverdon-les-Bains",
      yverdonTournamentId,
    ));

    const result = await collect(html, "2026-12-06T10:00:00.000Z");

    expect(result).toMatchObject({ scannedCount: 2, recentCount: 2 });
    expect(result.observations).toBeUndefined();
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates.map((candidate) => candidate.articleUrl)).toEqual([
      `https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=116`,
      `https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=116`,
    ]);
    expect(result.candidates.map((candidate) => candidate.excerpt)).toEqual([
      expect.stringContaining("HE - Serie 2 (simple) — Ronde 1."),
      expect.stringContaining("HE - Serie 2 (simple) — Ronde 2."),
    ]);
  });

  it("keeps Yann's Yverdon XD and HE draws separate without attributing other matches", async () => {
    const yannAndSabrina = [
      { name: "Yann Tercier", id: "127071" },
      { name: "Sabrina Roth", id: "103472" },
    ];
    const mixedMatches = [
      `
        <div class="match">
          <div class="match__header"><span>Kwartfinale</span></div>
          <div class="match__body">
            <div class="match__row-wrapper">
              <div class="match__row has-won">
                <a href="/sport/player.aspx?player=223">Yann Tercier</a>
                <a href="/sport/player.aspx?player=194">Sabrina Roth</a>
              </div>
              <div class="match__row"><span>Rast</span></div>
            </div>
            <div class="match__result"></div>
          </div>
        </div>
      `,
      matchHtml({
        date: "05.12.2026",
        stage: "Halve finale",
        teams: [
          [
            { name: "Alan Sterchi", id: "113621" },
            { name: "Ilena Raminhos", id: "200806" },
          ],
          yannAndSabrina,
        ],
        winnerTeamIndex: 1,
        scores: [["10", "15"], ["13", "15"]],
      }),
      matchHtml({
        date: "05.12.2026",
        stage: "Finale",
        teams: [
          yannAndSabrina,
          [
            { name: "Benjamin Dornois", id: "405515" },
            { name: "Marie Roig-Pons", id: "403050" },
          ],
        ],
        winnerTeamIndex: 0,
        scores: [["15", "11"], ["14", "16"], ["15", "9"]],
      }),
    ].join("");
    const mixedGroupMatches = [
      [
        "Ronde 1",
        [
          { name: "Sébastien Grosdemange", id: "204988" },
          { name: "Nongyao Wongthai", id: "109359" },
        ],
        [["15", "12"], ["15", "8"]],
      ],
      [
        "Ronde 2",
        [
          { name: "Baptiste Borel", id: "405522" },
          { name: "Olivia Morel", id: "207327" },
        ],
        [["15", "10"], ["15", "5"]],
      ],
      [
        "Ronde 3",
        [
          { name: "Jonas Brunetti", id: "207499" },
          { name: "Maude Brosy", id: "203474" },
        ],
        [["15", "6"], ["15", "7"]],
      ],
    ].map(([stage, opponents, scores]) => matchHtml({
      date: "05.12.2026",
      stage: stage as string,
      teams: [
        yannAndSabrina,
        opponents as FixtureMember[],
      ],
      winnerTeamIndex: 0,
      scores: scores as string[][],
    })).join("");
    const unrelatedMatch = matchHtml({
      date: "05.12.2026",
      stage: "Ronde 3",
      teams: [
        [{ name: "Autre Joueur", id: "999001" }],
        [{ name: "Adversaire", id: "999002" }],
      ],
      winnerTeamIndex: 0,
      scores: [["15", "9"], ["15", "7"]],
    });
    const simpleMatches = [
      matchHtml({
        date: "05.12.2026",
        stage: "Kwartfinale",
        teams: [
          [{ name: "Yann Tercier", id: "127071" }],
          [{ name: "Alan Sterchi", id: "113621" }],
        ],
        winnerTeamIndex: 1,
        scores: [["4", "15"], ["4", "11"]],
      }),
      matchHtml({
        date: "05.12.2026",
        stage: "Ronde 2",
        teams: [
          [{ name: "Yann Tercier", id: "127071" }],
          [{ name: "Michel Jost", id: "203392" }],
        ],
        winnerTeamIndex: 0,
        scores: [["15", "10"], ["15", "9"]],
      }),
      matchHtml({
        date: "05.12.2026",
        stage: "Ronde 3",
        teams: [
          [{ name: "Yann Tercier", id: "127071" }],
          [{ name: "Nils Debernardi", id: "206639" }],
        ],
        winnerTeamIndex: 0,
        scores: [["15", "10"], ["15", "8"]],
      }),
    ];
    const events = [
      eventWithDrawsHtml(
        "XD - Serie 2",
        drawHtml(87, mixedMatches) + drawHtml(85, mixedGroupMatches + unrelatedMatch),
      ),
      eventWithDrawsHtml(
        "HE - Serie 2",
        drawHtml(123, simpleMatches[0]) + drawHtml(119, simpleMatches.slice(1).join("")),
      ),
    ].join("");
    const html = profileHtml(
      tournamentHtml(events, "RT - Tournoi d'Yverdon-les-Bains", yverdonTournamentId),
      {
        profileUuid: yannProfile.profileUuid,
        name: yannProfile.name,
        playerId: yannProfile.playerId,
        club: yannProfile.club,
      },
    );

    const result = await collectYann(html);

    expect(result).toMatchObject({ scannedCount: 9, recentCount: 8 });
    expect(result.candidates).toHaveLength(8);
    expect(result.observations).toEqual([
      expect.objectContaining({
        matchUrl: `https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=87`,
        status: "binding_error",
        warning: expect.stringContaining("HTML incomplet"),
      }),
    ]);
    expect(result.candidates.map((candidate) => candidate.articleUrl)).toEqual([
      ...Array(2).fill(`https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=87`),
      ...Array(3).fill(`https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=85`),
      `https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=123`,
      ...Array(2).fill(`https://sb.tournamentsoftware.com/sport/draw.aspx?id=${yverdonTournamentId}&draw=119`),
    ]);
    expect(result.candidates.slice(0, 5).map((candidate) => candidate.excerpt)).toEqual([
      expect.stringContaining("Adversaires : Alan Sterchi et Ilena Raminhos."),
      expect.stringContaining("Adversaires : Benjamin Dornois et Marie Roig-Pons."),
      expect.stringContaining("Adversaires : Sébastien Grosdemange et Nongyao Wongthai."),
      expect.stringContaining("Adversaires : Baptiste Borel et Olivia Morel."),
      expect.stringContaining("Adversaires : Jonas Brunetti et Maude Brosy."),
    ]);
    expect(result.candidates.slice(0, 5).every((candidate) =>
      candidate.excerpt.includes("Partenaire d’Yann Tercier : Sabrina Roth."))).toBe(true);
    expect(result.candidates.every((candidate) =>
      !candidate.excerpt.includes("Autre Joueur")
      && candidate.attributionEvidence.includes(
        "Équipe et position confirmées dans le match par l’identifiant membre 127071.",
      ))).toBe(true);
  });

  it("keeps both teams and the explicit winning team for mixed doubles", async () => {
    const mixed = matchHtml({
      date: "24.10.2026",
      stage: "Kwartfinale",
      teams: [
        [
          { name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID },
          { name: "Anja Stehlin", id: "205947" },
        ],
        [
          { name: "Alan Sterchi", id: "113621" },
          { name: "Katarzyna Wojtowicz", id: "106506" },
        ],
      ],
      winnerTeamIndex: 1,
      scores: [["12", "15"], ["10", "15"]],
    });
    const result = await collect(profileHtml(tournamentHtml(eventHtml("DX1", 4, mixed))));

    expect(result.candidates[0].excerpt).toContain("DX1 (mixte)");
    expect(result.candidates[0].excerpt).toContain("Partenaire d’Antoine Majeux : Anja Stehlin.");
    expect(result.candidates[0].excerpt).toContain(
      "Adversaires : Alan Sterchi et Katarzyna Wojtowicz.",
    );
    expect(result.candidates[0].excerpt).toContain(
      "Équipe gagnante explicite : Alan Sterchi et Katarzyna Wojtowicz.",
    );
    expect(result.candidates[0].excerpt).not.toContain("Classement final");
  });

  it("reads all four completed Mixte 2 matches when the profile omits the round label", async () => {
    const result = await collect(mixte2Fixture, "2026-11-01T10:00:00.000Z");

    expect(result).toMatchObject({ scannedCount: 4, recentCount: 4 });
    expect(result.observations).toBeUndefined();
    expect(result.candidates).toHaveLength(4);
    expect(result.candidates.every((candidate) =>
      candidate.articleUrl === "https://sb.tournamentsoftware.com/sport/draw.aspx?id=4F95D606-A2F3-43CC-9A22-DB82450789D0&draw=20"
      && candidate.title.endsWith("— Mixte 2")
      && candidate.resultKind === "collective_result"
      && candidate.eventDateFrom === "2026-10-31"
      && candidate.excerpt.includes("Mixte 2 (mixte).")
      && !candidate.excerpt.includes("23m")
      && !candidate.excerpt.includes("40m")
      && !candidate.excerpt.includes("41m")
      && !candidate.excerpt.includes("34m"))).toBe(true);
    expect(result.candidates.map((candidate) => candidate.excerpt)).toEqual([
      expect.stringContaining("Partenaire d’Antoine Majeux : Joy THÉRAULAZ."),
      expect.stringContaining("Adversaires : Anaïs NOSER et Olivier AMANTINI."),
      expect.stringContaining("Équipe gagnante explicite : Audrey PERROSET et Maxime MOREL."),
      expect.stringContaining("Scores du point de vue de l’équipe d’Antoine Majeux : 15-11, 9-15, 12-15."),
    ]);
    expect(result.candidates[0].excerpt).toContain(
      "Adversaires : Maude BROSY et Claude MEUWLY.",
    );
    expect(result.candidates[1].excerpt).toContain(
      "Scores du point de vue de l’équipe d’Antoine Majeux : 15-13, 15-12.",
    );
    expect(result.candidates[2].excerpt).toContain(
      "Scores du point de vue de l’équipe d’Antoine Majeux : 15-9, 13-15, 12-15.",
    );
    expect(result.candidates.every((candidate) =>
      candidate.attributionEvidence.includes(
        "Équipe et position confirmées dans le match par l’identifiant membre 206063.",
      ))).toBe(true);
  });

  it("does not turn a future incomplete match into a result or a current warning", async () => {
    const futureIncomplete = matchHtml({
      date: "02.11.2026",
      stage: "",
      scores: [],
    });
    const result = await collect(
      profileHtml(tournamentHtml(eventHtml("Mixte 2", 20, futureIncomplete))),
      "2026-11-01T10:00:00.000Z",
    );

    expect(result).toEqual({
      candidates: [],
      scannedCount: 1,
      recentCount: 0,
    });
  });

  it("uses the match date for the 30-day window", async () => {
    const oldMatch = matchHtml({ date: "01.08.2026" });
    const result = await collect(profileHtml(tournamentHtml(eventHtml("SM1", 1, oldMatch))));

    expect(result).toEqual({ candidates: [], scannedCount: 1, recentCount: 0 });
  });

  it("deduplicates the same official match discovered twice", async () => {
    const tournament = tournamentHtml(eventHtml("SM1", 1, matchHtml()));
    const result = await collect(profileHtml(`${tournament}${tournament}`));

    expect(result.scannedCount).toBe(2);
    expect(result.recentCount).toBe(1);
    expect(result.candidates).toHaveLength(1);
  });

  it("reports contradictory versions of the same discovered match", async () => {
    const first = tournamentHtml(eventHtml("SM1", 1, matchHtml()));
    const changed = tournamentHtml(eventHtml("SM1", 1, matchHtml({
      scores: [["15", "13"], ["9", "15"], ["14", "17"]],
    })));

    await expect(collect(profileHtml(`${first}${changed}`))).rejects.toThrow(
      "le même match officiel présente des données contradictoires",
    );
  });

  it("reports incomplete or ambiguous team identities", async () => {
    const incomplete = matchHtml({ includeH2h: false });
    const partial = await collect(profileHtml(tournamentHtml(eventHtml("DM2", 9, incomplete))));
    expect(partial).toMatchObject({
      candidates: [],
      scannedCount: 1,
      recentCount: 0,
      observations: [expect.objectContaining({
        status: "binding_error",
        matchUrl: `https://sb.tournamentsoftware.com/sport/draw.aspx?id=${tournamentId}&draw=9`,
        warning: expect.stringContaining("HTML incomplet"),
      })],
    });
    expect(partial.observations?.[0].warning).toContain("URL : https://sb.tournamentsoftware.com/");

    const duplicateOfficialId = matchHtml({
      teams: [
        [{ name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID }],
        [{ name: "Antoine Majeux", id: SWISS_BADMINTON_PLAYER_ID }],
      ],
    });
    const ambiguous = await collect(
      profileHtml(tournamentHtml(eventHtml("SM1", 1, duplicateOfficialId))),
    );
    expect(ambiguous.observations?.[0].warning).toContain(
      "les identifiants officiels des équipes sont ambigus",
    );
  });

  it("reports an HTTP refusal instead of returning no result", async () => {
    await expect(collectSwissBadmintonCandidates(athlete, {
      profile,
      dependencies: {
        fetch: vi.fn<typeof fetch>().mockResolvedValue(new Response("Forbidden", { status: 403 })),
        now: () => new Date("2026-10-26T10:00:00.000Z"),
      },
    })).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("rejects a CRM athlete that does not match the configured official pilot", async () => {
    await expect(collectSwissBadmintonCandidates(
      { ...athlete, name: "Autre athlète" },
      {
        profile,
        dependencies: {
          fetch: vi.fn<typeof fetch>(),
          now: () => new Date("2026-10-26T10:00:00.000Z"),
        },
      },
    )).rejects.toThrow("l’athlète CRM sélectionné ne concorde pas");
  });

  it("extracts and verifies official identities for two distinct profiles", async () => {
    const secondAthlete = {
      id: "second-athlete",
      name: "Deuxième Athlète",
      sport: "Badminton",
      club: "Autre Club",
    };
    const secondUuid = "11111111-1111-4111-8111-111111111111";
    const fetchFirst = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      profileHtml("<h3>Turniere</h3>"),
      { status: 200 },
    ));
    const fetchSecond = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      profileHtml("<h3>Turniere</h3>", {
        profileUuid: secondUuid,
        name: secondAthlete.name,
        playerId: "306064",
        club: secondAthlete.club,
      }),
      { status: 200 },
    ));

    const first = await verifySwissBadmintonProfile(athlete, {
      profileUrl: SWISS_BADMINTON_PROFILE_URL,
      dependencies: {
        fetch: fetchFirst,
        now: () => new Date("2026-10-26T10:00:00.000Z"),
      },
    });
    const second = await verifySwissBadmintonProfile(secondAthlete, {
      profileUrl: `https://sb.tournamentsoftware.com/player-profile/${secondUuid}`,
      dependencies: {
        fetch: fetchSecond,
        now: () => new Date("2026-10-26T10:00:00.000Z"),
      },
    });

    expect(first.officialIdentity).toMatchObject({ playerId: "206063", name: "Antoine Majeux" });
    expect(second.officialIdentity).toMatchObject({ playerId: "306064", name: "Deuxième Athlète" });
  });

  it("rejects a manually supplied player ID that differs from the official profile", async () => {
    await expect(verifySwissBadmintonProfile(athlete, {
      profileUrl: SWISS_BADMINTON_PROFILE_URL,
      playerId: "999999",
      dependencies: {
        fetch: vi.fn<typeof fetch>().mockResolvedValue(new Response(profileHtml(""), { status: 200 })),
        now: () => new Date("2026-10-26T10:00:00.000Z"),
      },
    })).rejects.toThrow("ne concorde pas avec le profil officiel");
  });

  it("accepts a manual fallback ID only when an unambiguous source marker confirms it", async () => {
    const html = `
      <html>
        <body data-profile="${profileUuid}">
          <h2>Antoine Majeux</h2>
          <input type="hidden" name="PlayerID" value="${SWISS_BADMINTON_PLAYER_ID}">
          <a href="/association/group/official">BC Bulle</a>
        </body>
      </html>
    `;
    const dependencies = {
      fetch: vi.fn<typeof fetch>().mockImplementation(
        async () => new Response(html, { status: 200 }),
      ),
      now: () => new Date("2026-10-26T10:00:00.000Z"),
    };

    await expect(verifySwissBadmintonProfile(athlete, {
      profileUrl: SWISS_BADMINTON_PROFILE_URL,
      dependencies,
    })).rejects.toThrow("saisissez-le manuellement");

    const verified = await verifySwissBadmintonProfile(athlete, {
      profileUrl: SWISS_BADMINTON_PROFILE_URL,
      playerId: SWISS_BADMINTON_PLAYER_ID,
      dependencies,
    });
    expect(verified.officialIdentity.playerId).toBe(SWISS_BADMINTON_PLAYER_ID);
  });

  it("reports a club difference without rejecting the verified identity", async () => {
    const verification = await verifySwissBadmintonProfile(
      { ...athlete, club: "Ancien Club CRM" },
      {
        profileUrl: SWISS_BADMINTON_PROFILE_URL,
        dependencies: {
          fetch: vi.fn<typeof fetch>().mockResolvedValue(new Response(profileHtml(""), { status: 200 })),
          now: () => new Date("2026-10-26T10:00:00.000Z"),
        },
      },
    );

    expect(verification.clubComparison).toBe("different");
    expect(verification.evidence.join(" ")).toContain("confirmation Admin requise");
  });
});
