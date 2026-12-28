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
 * did in May 2022, but for the two given here. Nine of the 19 have an order on communities since, which moves some wards'
 * edges: Ceredigion, Conwy, Flintshire, Gwynedd, Newport, Pembrokeshire, Rhondda Cynon Taf, Swansea and Torfaen. One of the
 * nine changes a number, Ceredigion's (article 17 of https://www.legislation.gov.uk/wsi/2026/94/made). Newport has an order
 * besides that gives Llanwern a second councillor and changes nothing else
 * (https://www.dbcc.gov.wales/reviews/11-26/the-llanwern-electoral-arrangements-order-2026, 25 November 2026, with no number
 * on it yet). The other ten have no order on the Commission's list (https://www.dbcc.gov.wales/reviews). Each council's seats
 * at the last election add up to its number of councillors today.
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
    newport: { llanwern: 2 },
    pembrokeshire: {},
    powys: {},
    "rhondda-cynon-taf": {},
    swansea: {},
    torfaen: {},
    wrexham: {},
  },
};

/**
 * An order on communities, which moves the edges of some wards where a council keeps its wards of 2021. From the election of
 * `from`: the registered voters who come into a ward or leave it, and how many it had before. A ward not listed keeps every
 * voter it has. Null where what we can read of the report doesn't settle the count.
 *
 * Most counts are the report's own, change by change. Our reader gets no further than its first 120,000 characters, so the
 * others come from its table of voters before and after, together with the order's list of transfers: where only one answer
 * fits, it is given. Each council's table adds up with the moves here. No result is held under another name for any of these
 * wards, so a change here needs no new `NEXT_WARDS_CHECKED`.
 */
export interface CommunityOrder {
  from: string;
  order: string;
  report: string;
  /** The report's table of each ward's voters before and after, where it is a document of its own. */
  table?: string;
  moves: Record<string, [voters: number, of: number] | null>;
}

export const COMMUNITY_ORDERS: Record<string, CommunityOrder> = {
  ceredigion: {
    from: "2027-05-06",
    order: "https://www.legislation.gov.uk/wsi/2026/94/made",
    report: "https://d34hss7hg6i3n.cloudfront.net/reviews/Final-Recommendations-Report-V9_Final_2024-11-25-110219_nrpt.pdf",
    table: "https://d34hss7hg6i3n.cloudfront.net/reviews/3.-App-3-Ceredigion-Proposed-Electoral-Arrangements_E.pdf",
    moves: {
      "aberaeron-and-aberarth": [3, 1_408],
      "aberporth-and-y-ferwig": [22, 2_833],
      "aberystwyth-morfa-a-glais": [28, 3_864],
      "aberystwyth-penparcau": [1, 2_190],
      "beulah-and-llangoedmor": [19, 2_413],
      borth: [10, 1_687],
      "ciliau-aeron": [10, 1_638],
      faenor: [18, 1_577],
      "llanbadarn-fawr": [21, 1_647],
      llandyfriog: [3, 1_485],
      "llandysilio-and-llangrannog": [2, 1_539],
      "llandysul-north-and-troedyraur": [18, 1_850],
      "llandysul-south": [15, 1_507],
      llanfarian: [8, 1_244],
      // At least 20 of 1,202: it trades voters with Llangybi, and the count of one of those moves can't be read.
      "llanfihangel-ystrad": null,
      llangeitho: [49, 1_191],
      // At least.
      llangybi: [57, 1_697],
      llannarth: [9, 1_253],
      llanrhystyd: [4, 1_262],
      llansanffraid: [8, 1_647],
      llanwenog: [9, 1_452],
      lledrod: [8, 1_255],
      melindwr: [2, 1_626],
      mwldan: [50, 1_526],
      "new-quay-and-llanllwchaearn": [9, 1_612],
      penbryn: [9, 1_106],
      teifi: [40, 1_799],
      tirymynach: [16, 1_408],
      trefeurig: [2, 1_484],
      "tregaron-and-ystrad-fflur": [2, 1_574],
      ystwyth: [2, 1_719],
    },
  },
  pembrokeshire: {
    from: "2027-05-06",
    order: "https://www.legislation.gov.uk/wsi/2026/83/made",
    report: "https://d34hss7hg6i3n.cloudfront.net/reviews/Web_Final-Recommendations-Report-V9_e.pdf",
    table: "https://d34hss7hg6i3n.cloudfront.net/reviews/3.-Pembrokeshire-Table-of-Recommended-Electoral-Arrangements_e.pdf",
    moves: {
      // At least 21 of 1,612, and of Kilgetty and Begelly's 1,917: the two trade voters both ways.
      "amroth-and-saundersfoot-north": null,
      "kilgetty-and-begelly": null,
      // At least 8 of 1,685: it trades voters with Crymych and Cilgerran.
      "boncath-and-clydau": null,
      "bro-gwaun": [11, 1_534],
      camrose: [1, 1_522],
      // At most.
      "carew-and-jeffreyston": [14, 1_634],
      "cilgerran-and-eglwyswrw": [89, 1_895],
      // At least.
      "crymych-and-mynachlog-ddu": [81, 1_917],
      "east-williamston": [6, 1_543],
      "fishguard-north-west": [8, 1_234],
      "haverfordwest-priory": [6, 2_134],
      hundleton: [4, 1_423],
      "lampeter-velfrey": [3, 1_278],
      lamphey: [3, 1_443],
      letterston: [3, 1_889],
      maenclochog: [26, 1_740],
      martletwy: [23, 1_517],
      "narberth-rural": [10, 1_371],
      "narberth-urban": [7, 1_853],
      "neyland-east": [4, 1_772],
      "neyland-west": [4, 1_649],
      "pembroke-monkton-and-st-mary-south": [4, 2_703],
      "pembroke-st-mary-north": [3, 1_731],
      "saundersfoot-south": [1, 1_311],
      solva: [24, 1_354],
      "st-davids": [24, 1_557],
      "st-florence-and-st-mary-out-liberty": [9, 1_347],
      "st-ishmaels": [9, 1_848],
      "the-havens": [2, 1_591],
      wiston: [13, 1_619],
    },
  },
  "rhondda-cynon-taf": {
    from: "2027-05-06",
    order: "https://d34hss7hg6i3n.cloudfront.net/reviews/The-Rhondda-Cynon-Taf-Communities-Order-2025.pdf",
    report: "https://www.rctcbc.gov.uk/EN/Council/Votingandelections/RelatedDocuments/CommunityReview/RCTFinalRecommendations.pdf",
    moves: {
      "brynna-and-llanharan": [182, 6_862],
      "llantrisant-and-talbot-green": [173, 5_327],
      "pontyclun-central": [90, 2_314],
      "pontyclun-east": [88, 1_913],
      "pontyclun-west": [11, 2_624],
    },
  },
  swansea: {
    from: "2027-05-06",
    order: "https://www.legislation.gov.uk/wsi/2026/95/made",
    report: "https://d34hss7hg6i3n.cloudfront.net/reviews/Final-Recommendations-Report-V8_Web.pdf",
    table: "https://d34hss7hg6i3n.cloudfront.net/reviews/3.-App-3-Swansea-Table-of-Proposed-Electoral-Arrangements_E_2024-10-29-120602_iutl.pdf",
    moves: {
      "bon-y-maen": [8, 5_561],
      clydach: [269, 6_736],
      cockett: [29, 7_952],
      cwmbwrla: [25, 5_678],
      "dunvant-and-killay": [5, 7_441],
      fairwood: [29, 2_265],
      "gorseinon-and-penyrheol": [89, 7_937],
      gowerton: [3, 3_968],
      landore: [19, 4_820],
      llangyfelach: [34, 2_256],
      llansamlet: [277, 11_349],
      llwchwr: [87, 7_645],
      morriston: [15, 12_437],
      mumbles: [51, 6_188],
      "mynydd-bach": [34, 6_641],
      "pen-clawdd": [27, 2_937],
      penderry: [27, 7_687],
      pontarddulais: [4, 5_256],
      "pontlliw-and-tircoed": [4, 2_108],
      sketty: [70, 11_078],
      "st-thomas": [3, 4_854],
      townhill: [10, 5_912],
      uplands: [57, 10_223],
      waunarlwydd: [5, 2_610],
      "west-cross": [51, 5_186],
    },
  },
};

/**
 * Wards whose id Democracy Club has spelt in two ways, by council: the id until now, and the one on the ballots to come. The
 * ward's name has not changed. In England each is a name written with "and" until now and with "&" from May: its council's
 * map changes too, which the feed says of every ward there (`boundariesChanged`). Each old id was seen in the address of
 * Democracy Club's page on the ward's last election, but for Somerset's: that one is written as the other Somerset wards of
 * the same day are ("curry-rivel-and-langport"). If it is wrong, the ward goes on without a last result.
 */
export const SPELT_TWICE: Record<string, Record<string, string>> = {
  "cheshire-east": { "nantwich-north-and-west": "nantwich-north-west", "nantwich-south-and-stapeley": "nantwich-south-stapeley" },
  cumberland: { "corby-and-hayton": "corby-hayton" },
  "east-riding-of-yorkshire": { "bridlington-central-and-old-town": "bridlington-central-old-town", "willerby-and-kirk-ella": "willerby-kirk-ella" },
  "rhondda-cynon-taf": { "tafs-well": "taffs-well" },
  somerset: { "blackdown-and-neroche": "blackdown-neroche" },
  "westmorland-and-furness": {
    "bowness-and-lyth": "bowness-lyth",
    "hawcoat-and-newbarns": "hawcoat-newbarns",
    "hesket-and-lazonby": "hesket-lazonby",
    "kendal-strickland-and-fell": "kendal-strickland-fell",
    "old-barrow-and-hindpool": "old-barrow-hindpool",
    "ormsgill-and-parkside": "ormsgill-parkside",
    "risedale-and-roosecote": "risedale-roosecote",
  },
};
