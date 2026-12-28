/**
 * Three Welsh councils' wards from the election of 6 May 2027, by the order that makes each council's new map.
 *
 * The orders spell many wards in another way ("Betws" is now "Y Betws") and move some boundaries. Until 28 December 2026
 * the site matched wards by their ids and names alone, so a ward that was only respelt had lost its last result, and none
 * of the three councils' 103 wards had census figures.
 *
 * Each ward is listed by its id on the ballots to come. The names, the number of councillors and the areas are in the
 * orders and in the Commission's final reports. Those reports compare each new ward with the wards as an earlier order on
 * communities had just left them, not as they were when people voted in 2022. The voters who changed ward with that earlier
 * order are in the reports on communities. Nothing here is worked out from a likeness between names.
 *
 * `src/lib/next-wards.ts` reads this. When an entry is added or changed, change `NEXT_WARDS_CHECKED` as well: the
 * `ward-results` job then reads the results again the same day, because only its source has the old wards' results.
 */

export interface NextWard {
  /** How many councillors it elects from then. */
  councillors: number;
  /** The ward it is now, by its official name, where the order gives it another. Two names are two whole wards joined. Null where it is made from parts of others. */
  was?: string | [string, string] | null;
  /**
   * The registered voters who come into the ward or leave it with the new boundaries, and how many the ward had before.
   * Absent where none do. "redrawn" where the reports give no single count: each of those is more than 1 in 25.
   */
  moves?: [voters: number, of: number] | "redrawn";
}

export interface NextMap {
  /** The day the new wards start. */
  from: string;
  order: string;
  reports: string[];
  wards: Record<string, NextWard>;
}

export const NEXT_WARDS_CHECKED = "2026-12-28";

export const NEXT_MAPS: Record<string, NextMap> = {
  caerphilly: {
    from: "2027-05-06",
    order: "https://www.legislation.gov.uk/wsi/2026/126/made",
    reports: ["https://www.dbcc.gov.wales/reviews/03-26/caerffili-argymhellion-terfynol", "https://www.dbcc.gov.wales/reviews/05-24/caerphilly-community-review-final-recommendations"],
    wards: {
      "aber-valley": { councillors: 3 },
      // Loses the Park area of Bargoed to Gilfach.
      "aberbargoed-bargoed": { councillors: 3, was: "Aberbargoed and Bargoed", moves: "redrawn" },
      "aber-carn": { councillors: 2, was: "Abercarn" },
      argoed: { councillors: 1 },
      "bedwas-trethomas": { councillors: 3, was: "Bedwas and Trethomas" },
      blackwood: { councillors: 3 },
      "cefn-fforest-pengam": { councillors: 3, was: "Cefn Fforest and Pengam", moves: [100, 5_426] },
      crosskeys: { councillors: 1 },
      crumlin: { councillors: 2 },
      "cwm-darran": { councillors: 1, was: "Darran Valley" },
      gilfach: { councillors: 1, moves: "redrawn" },
      hengoed: { councillors: 2, moves: [323, 4_054] },
      llanbradach: { councillors: 2, moves: [4, 3_124] },
      "machen-rudry": { councillors: 2, was: "Machen and Rudry" },
      maesycwmwr: { councillors: 1, was: "Maesycwmmer", moves: [278, 1_937] },
      "morgan-jones": { councillors: 3 },
      "moriah-pontlotyn": { councillors: 2, was: "Moriah and Pontlottyn" },
      nelson: { councillors: 2, moves: [8, 3_531] },
      "new-tredegar": { councillors: 2 },
      newbridge: { councillors: 3 },
      penmaen: { councillors: 2 },
      penyrheol: { councillors: 4 },
      "pontllan-fraith": { councillors: 3, was: "Pontllanfraith", moves: [278, 6_103] },
      risca: { councillors: 4, was: ["Risca East", "Risca West"] },
      "sant-catwg": { councillors: 3, was: "St Cattwg", moves: [71, 5_469] },
      "sant-martin": { councillors: 3, was: "St Martins" },
      twyncarno: { councillors: 1, was: "Twyn Carno" },
      van: { councillors: 2 },
      "ynys-ddu": { councillors: 2, was: "Ynysddu" },
      "ystrad-mynach": { councillors: 2, moves: [264, 4_017] },
    },
  },
  carmarthenshire: {
    from: "2027-05-06",
    order: "https://www.legislation.gov.uk/wsi/2026/125/made",
    reports: ["https://www.dbcc.gov.wales/reviews/01-26/carmarthenshire-final-recommendations"],
    wards: {
      "aberbythych-gors-las": { councillors: 3, was: ["Gorslas", "Llanfihangel Aberbythych"] },
      abergwili: { councillors: 1 },
      ammanford: { councillors: 2 },
      bigyn: { councillors: 3 },
      "burry-port": { councillors: 2 },
      "bynea-llwynhendy": { councillors: 3, was: ["Bynea", "Llwynhendy"] },
      "carmarthen-town-north-and-south": { councillors: 3 },
      "carmarthen-town-west": { councillors: 2 },
      "cenarth-llangeler": { councillors: 2, was: "Cenarth and Llangeler" },
      "cil-y-cwm": { councillors: 1, was: "Cilycwm" },
      "cwarter-bach": { councillors: 1 },
      "cynwyl-elfed": { councillors: 1 },
      "dafen-felin-foel": { councillors: 2, was: "Dafen and Felinfoel" },
      elli: { councillors: 1 },
      glanaman: { councillors: 1, was: "Glanamman" },
      "glan-y-mor": { councillors: 2, was: "Glanymor" },
      glyn: { councillors: 1, moves: [2, 1_756] },
      hengoed: { councillors: 2 },
      "kidwelly-st-ishmael": { councillors: 2, was: "Kidwelly and St Ishmael" },
      "laugharne-township": { councillors: 1 },
      llanboidy: { councillors: 1 },
      llanddarog: { councillors: 1 },
      llandeilo: { councillors: 1 },
      llandovery: { councillors: 1 },
      "llandybie-pen-y-groes": { councillors: 3, was: ["Llandybie", "Penygroes"] },
      llanegwad: { councillors: 1 },
      "llanfihangel-ar-arth": { councillors: 1 },
      llangadog: { councillors: 1 },
      llangennech: { councillors: 2 },
      llangyndeyrn: { councillors: 2, moves: [21, 4_313] },
      llangynnwr: { councillors: 1, was: "Llangunnor" },
      "llan-non": { councillors: 2, was: "Llannon" },
      "llansteffan-sancler": { councillors: 2, was: "St Clears and Llansteffan" },
      llanybydder: { councillors: 1 },
      lliedi: { councillors: 2 },
      "manordeilo-salem": { councillors: 1, was: "Manordeilo and Salem" },
      pembrey: { councillors: 2 },
      pontyberem: { councillors: 1, moves: [2, 2_220] },
      saron: { councillors: 2 },
      "swiss-valley": { councillors: 1 },
      "tre-lech": { councillors: 1, was: "Trelech" },
      trimsaran: { councillors: 1, moves: [17, 1_968] },
      "ty-croes-yr-hendy": { councillors: 2, was: ["Tycroes", "Hendy"] },
      tyisha: { councillors: 2 },
      whitland: { councillors: 1 },
      "y-betws": { councillors: 1, was: "Betws" },
      "y-garnant": { councillors: 1, was: "Garnant" },
    },
  },
  "vale-of-glamorgan": {
    from: "2027-05-06",
    order: "https://www.legislation.gov.uk/wsi/2026/127/made",
    reports: ["https://www.dbcc.gov.wales/reviews/01-26/vale-of-glamorgan-final-recommendations", "https://www.dbcc.gov.wales/reviews/04-24/the-vale-of-glamorgan-community-review-final-recommendations"],
    wards: {
      baruc: { councillors: 3, moves: "redrawn" },
      buttrills: { councillors: 2, moves: "redrawn" },
      cadog: { councillors: 4, was: "Cadoc", moves: [401, 7_512] },
      castleland: { councillors: 2, moves: "redrawn" },
      cornerswell: { councillors: 2, moves: [10, 4_119] },
      // Plymouth, with Cosmeston out of Sully.
      "cosmeston-plymouth": { councillors: 3, was: null },
      court: { councillors: 2, moves: [336, 3_510] },
      cowbridge: { councillors: 2, moves: "redrawn" },
      "dinas-powys": { councillors: 4, moves: [262, 6_797] },
      dyfan: { councillors: 3, moves: "redrawn" },
      gibbonsdown: { councillors: 2, moves: [82, 3_968] },
      illtud: { councillors: 3, was: "Illtyd", moves: [1_062, 6_372] },
      llandough: { councillors: 1, moves: [192, 1_642] },
      llandow: { councillors: 2, moves: "redrawn" },
      "llantwit-major": { councillors: 4, moves: "redrawn" },
      // The community of Penllyn, out of Cowbridge.
      "pen-llin": { councillors: 1, was: null },
      "peterston-super-ely": { councillors: 1, moves: "redrawn" },
      "sain-nicolas-llancarfan": { councillors: 1, was: "St Nicholas and Llancarfan", moves: "redrawn" },
      "st-athan": { councillors: 2 },
      "st-augustines": { councillors: 3 },
      "st-brides-major": { councillors: 2 },
      stanwell: { councillors: 2, moves: [62, 3_464] },
      sully: { councillors: 2, moves: "redrawn" },
      // Out of Baruc, Buttrills and Castleland.
      waterfront: { councillors: 2, was: null },
      wenvoe: { councillors: 1, moves: "redrawn" },
      "y-rhws": { councillors: 3, was: "Rhoose" },
    },
  },
};

/**
 * The other 19 Welsh councils vote in the wards of the 2021 orders again, and each ward elects as many councillors as it
 * did in May 2022, but for the one given here. Nine of the 19 have an order on communities since, which moves some wards'
 * edges: Ceredigion, Conwy, Flintshire, Gwynedd, Newport, Pembrokeshire, Rhondda Cynon Taf, Swansea and Torfaen. Only
 * Ceredigion's changes a number (article 17 of https://www.legislation.gov.uk/wsi/2026/94/made). The other ten have none on
 * the Commission's list (https://www.dbcc.gov.wales/reviews). Each council's seats add up to its number of councillors.
 */
export const WARDS_OF_2021: { until: string; councils: Record<string, Record<string, number>> } = {
  until: "2027-05-06",
  councils: {
    "blaenau-gwent": {},
    bridgend: {},
    cardiff: {},
    ceredigion: { "aberystwyth-morfa-a-glais": 3 },
    conwy: {},
    denbighshire: {},
    flintshire: {},
    gwynedd: {},
    anglesey: {},
    "merthyr-tydfil": {},
    monmouthshire: {},
    "neath-port-talbot": {},
    newport: {},
    pembrokeshire: {},
    powys: {},
    "rhondda-cynon-taf": {},
    swansea: {},
    torfaen: {},
    wrexham: {},
  },
};

/** Wards whose id Democracy Club has spelt in two ways, by council: the id until now, and the one on the ballots to come. The ward's name has not changed. */
export const SPELT_TWICE: Record<string, Record<string, string>> = {
  "rhondda-cynon-taf": { "tafs-well": "taffs-well" },
};
