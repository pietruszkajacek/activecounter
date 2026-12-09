
export const APP_CONFIG = {
  demoMode: true,
  creatorProfileImageUrl: "https://lh3.googleusercontent.com/-tvVFPvTC8g8/AAAAAAAAAAI/AAAAAAAAAAA/ALKGfkleKJvmQQNXYB-ol854__RR6q6l0Q/photo.jpg?sz=100",
  defaultAvatarUrl: "https://lh3.googleusercontent.com/a-/AOh14Gj-cdUSUVoEge7rD5a063tQkyTDT3mripEuDZ0v=s100"
} as const;

export const templateDatabaseFile = '0000 consotemplate';
export const missingStoreTemplateError = "Brak szablonu pliku sklepu";

export const rootDir = 'ActiveCounter';

// export const rootDir = 'DACKonso';

export const monthlySummarySheetName = "Zestawienie";

export const monthlySummaryGroupsSheetName = "Konsolidacje";

export const monthNames = [
  "Styczeń",
  "Luty",
  "Marzec",
  "Kwiecień",
  "Maj",
  "Czerwiec",
  "Lipiec",
  "Sierpień",
  "Wrzesień",
  "Październik",
  "Listopad",
  "Grudzień",
];

export const stores = [
  { country: "PL", nr: "0001", name: "Sklep 001" },
  { country: "PL", nr: "0002", name: "Sklep 002" },
  { country: "PL", nr: "0003", name: "Sklep 003" },
  { country: "PL", nr: "0004", name: "Sklep 004" },
  { country: "PL", nr: "0005", name: "Sklep 005" },
  { country: "PL", nr: "0006", name: "Sklep 006" },
  { country: "PL", nr: "0007", name: "Sklep 007" },
  { country: "PL", nr: "0008", name: "Sklep 008" },
  { country: "PL", nr: "0009", name: "Sklep 009" },
  { country: "PL", nr: "0010", name: "Sklep 010" },
  { country: "PL", nr: "0011", name: "Sklep 011" },
  { country: "PL", nr: "0012", name: "Sklep 012" },
  { country: "PL", nr: "0013", name: "Sklep 013" },
  { country: "PL", nr: "0014", name: "Sklep 014" },
  { country: "PL", nr: "0015", name: "Sklep 015" },
  { country: "PL", nr: "0016", name: "Sklep 016" },
  { country: "PL", nr: "0017", name: "Sklep 017" },
  { country: "PL", nr: "0018", name: "Sklep 018" },
  { country: "PL", nr: "0019", name: "Sklep 019" },
  { country: "PL", nr: "0020", name: "Sklep 020" },
  { country: "PL", nr: "0021", name: "Sklep 021" },
  { country: "PL", nr: "0022", name: "Sklep 022" },
  { country: "PL", nr: "0023", name: "Sklep 023" },
  { country: "PL", nr: "0024", name: "Sklep 024" },
  { country: "PL", nr: "0025", name: "Sklep 025" },
  { country: "PL", nr: "0026", name: "Sklep 026" },
  { country: "PL", nr: "0027", name: "Sklep 027" },
  { country: "PL", nr: "0028", name: "Sklep 028" },
  { country: "PL", nr: "0029", name: "Sklep 029" },
  { country: "PL", nr: "0030", name: "Sklep 030" },
  { country: "PL", nr: "0031", name: "Sklep 031" },
  { country: "PL", nr: "0032", name: "Sklep 032" },
  { country: "PL", nr: "0033", name: "Sklep 033" },
  { country: "PL", nr: "0034", name: "Sklep 034" },
  { country: "PL", nr: "0035", name: "Sklep 035" },
  { country: "PL", nr: "0036", name: "Sklep 036" },
  { country: "PL", nr: "0037", name: "Sklep 037" },
  { country: "PL", nr: "0038", name: "Sklep 038" },
  { country: "PL", nr: "0039", name: "Sklep 039" },
  { country: "PL", nr: "0040", name: "Sklep 040" },
  { country: "PL", nr: "0041", name: "Sklep 041" },
  { country: "PL", nr: "0042", name: "Sklep 042" },
  { country: "PL", nr: "0043", name: "Sklep 043" },
  { country: "PL", nr: "0044", name: "Sklep 044" },
  { country: "PL", nr: "0045", name: "Sklep 045" },
  { country: "PL", nr: "0046", name: "Sklep 046" },
  { country: "PL", nr: "0047", name: "Sklep 047" },
  { country: "PL", nr: "0048", name: "Sklep 048" },
  { country: "PL", nr: "0049", name: "Sklep 049" },
  { country: "PL", nr: "0050", name: "Sklep 050" },
  { country: "PL", nr: "0051", name: "Sklep 051" },
  { country: "PL", nr: "0052", name: "Sklep 052" },
  { country: "PL", nr: "0053", name: "Sklep 053" },
  { country: "PL", nr: "0054", name: "Sklep 054" },
  { country: "PL", nr: "0055", name: "Sklep 055" },
  { country: "PL", nr: "0056", name: "Sklep 056" },
  { country: "PL", nr: "0057", name: "Sklep 057" },
  { country: "PL", nr: "0058", name: "Sklep 058" },
  { country: "PL", nr: "0059", name: "Sklep 059" },
  { country: "PL", nr: "0060", name: "Sklep 060" },
  { country: "PL", nr: "0061", name: "Sklep 061" },
  { country: "PL", nr: "0062", name: "Sklep 062" },
  { country: "PL", nr: "0063", name: "Sklep 063" },
  { country: "PL", nr: "0064", name: "Sklep 064" },
  { country: "PL", nr: "0065", name: "Sklep 065" },
  { country: "PL", nr: "0066", name: "Sklep 066" },
  { country: "PL", nr: "0067", name: "Sklep 067" },
  { country: "PL", nr: "HQ", name: "Centrala" },
  { country: "PL", nr: "LOG-01", name: "Centrum Logistyczne A" },
  { country: "PL", nr: "LOG-02", name: "Centrum Logistyczne B" },
] as const;

export const consolidations = [
  { id: "pok", name: "POK" },
  { id: "dzs", name: "Dział sportowy" },
  { id: "ser", name: "Serwis" },
  { id: "hos", name: "Hostessa / Event zewn." },
];

type POK = "POK";
type DZS = "Dział sportowy";
type SER = "Serwis";
type HOS = "Hostessa / Event zewn.";

type test = {
  pok: POK;
  dzs: DZS;
  ser: SER;
  hos: HOS;
};

export const consolidations2: test = {
  pok: "POK",
  dzs: "Dział sportowy",
  ser: "Serwis",
  hos: "Hostessa / Event zewn.",
};

export const stackedBarChartCol = {
  pok: "#3743bb",
  dzs: "#0077d0",
  ser: "#0097af",
  hos: "#3cae89",
  ngr: '#cccccc'
};
