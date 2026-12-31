/**
 * Wards that a council's own list spells in a way no rule can match to the official name (src/lib/ward-names.ts): the
 * official name, then the council's. The official names are the Office for National Statistics' list of May 2026.
 *
 * Checked by hand on 27 December 2026 against both lists in full, and Aberdeen's on 31 December: each is the ward left
 * over on both.
 */
export const WARD_SPELLINGS: Record<string, Record<string, string>> = {
  "aberdeen-city": { "George St/Harbour": "George Street/ Harbour" },
  birmingham: { "Bordesley & Highgate": "Bordesely & Highgate", "Bordesley Green": "Bordesely Green", "Rubery & Rednal": "Rubery & Rednall" },
  cardiff: { Radyr: "Radyr and Morganstown" },
  carmarthenshire: { Glanamman: "Glanaman" },
  "city-of-london": { Bridge: "Bridge and Bridge Without" },
  conwy: { Towyn: "Tywyn / Towyn" },
  doncaster: { "Adwick le Street & Carcroft": "Adwick and Carcroft", "Tickhill & Wadsworth": "Tickhill and Wadworth" },
  "east-dunbartonshire": { "Kirkintilloch East and North and Twechar": "Kirkintilloch North & East & Twechar" },
  gwynedd: {
    "Bowydd a'r Rhiw": "Bowydd and Rhiw",
    "Brithdir and Llanfachreth/Ganllwyd/Llanelltyd": "Brithdir and Llanfachreth / Y Ganllwyd / Llanelltyd",
    Criccieth: "Cricieth",
    "Diffwys a Maenofferen": "Diffwys and Maenofferen",
    "Y Bontnewydd": "Bontnewydd",
  },
  lewes: { "Plumpton, Streat, East Chiltington & St John": "Plumpton Streat East Chiltington & St John Without" },
  monmouthshire: { Llanelly: "Llanelly Hill", "Llanfoist Fawr and Govilon": "Llanfoist & Govilon" },
  "neath-port-talbot": { "Gwaun-Cae-Gurwen and Lower Brynamman": "Gwaun-Cae-Gurwen and Lower Brynaman" },
  pembrokeshire: { "Cilgerran and Eglwyswrw": "Cilgerran" },
  "rhondda-cynon-taf": { "Penrhiw-ceibr": "Penrhiwceiber", "Rhydfelen Central": "Rhydfelin Central" },
  warwickshire: { Hillmorton: "Hilmorton" },
};
