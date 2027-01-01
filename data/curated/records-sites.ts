/**
 * Where councils keep their meetings, and what the site told us when we asked: the ones found or settled by hand.
 *
 * The weekly census (pipeline/jobs/census.ts) looks for a council's meetings site by itself and writes what it finds to
 * platforms.json. It can't find every one, and it must not go on looking where a council has said no. So what stands here
 * goes before platforms.json: the census looks for no other address, asks nothing of a site that said no, and asks one
 * that didn't answer once a week. Only where a council has a system of its own does it go on looking, so that the nightly
 * checks tell us when one moves to a system we can read.
 *
 * An answer is one of pipeline/lib/refusal.ts's. When a council gives us access, or a silent site starts to answer, change
 * its answer here and add its id to `active` in platforms.json. Every site was asked directly, under our own name: once, or
 * up to seven times where nothing came back.
 *
 * When a council we read says no, give it an entry here ("in-writing" where it wrote to tell us), take it out of
 * agreed-reads.ts and leave its id in `active`. From then on nothing is asked of it. What we hold stays, and its pages say
 * when it was last read.
 */
import { CLEAR_NO, type SiteAnswer } from "../../pipeline/lib/refusal";

export interface RecordsSite {
  /** "other" is a system of the council's own, which we have no reader for: the address is only for people to follow. */
  system: "moderngov" | "cmis" | "other";
  /** The root of its meetings site, or the page its meetings start from. */
  url: string;
  /** On CMIS, the page that lists its committees, where that isn't Committees.aspx. */
  list?: string;
  answer: SiteAnswer;
  /** The day it was last asked by hand. */
  asked: string;
  /** The council's own website, where GOV.UK's list has none for it or an old one. */
  website?: string;
}

export const RECORDS_SITES: Record<string, RecordsSite> = {
  // They answer, and are read each day.
  // Its own name for the site, committees.aberdeencity.gov.uk, leads to this one and gives us no answer.
  "aberdeen-city": { system: "moderngov", url: "https://aberdeen.moderngov.co.uk", answer: "open", asked: "2026-12-28" },
  babergh: { system: "moderngov", url: "https://baberghmidsuffolk.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  barnsley: { system: "moderngov", url: "https://barnsleymbc.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  "bournemouth-christchurch-and-poole": { system: "moderngov", url: "https://democracy.bcpcouncil.gov.uk", answer: "open", asked: "2026-12-27", website: "https://www.bcpcouncil.gov.uk" },
  "central-bedfordshire": { system: "moderngov", url: "https://centralbeds.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  huntingdonshire: { system: "moderngov", url: "https://democracy.huntingdonshire.gov.uk/moderngov", answer: "open", asked: "2026-12-27" },
  luton: { system: "cmis", url: "https://democracy.luton.gov.uk/cmis5public", answer: "open", asked: "2026-12-27", website: "https://www.luton.gov.uk" },
  // Silent from 30 November 2026 until it answered on 29 December, and again the day after. What we hold is shown, and each night asks again.
  medway: { system: "moderngov", url: "https://democracy.medway.gov.uk", answer: "open", asked: "2026-12-29" },
  "mid-suffolk": { system: "moderngov", url: "https://baberghmidsuffolk.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  "milton-keynes": { system: "moderngov", url: "https://milton-keynes.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  "north-northamptonshire": { system: "moderngov", url: "https://northnorthants.moderngov.co.uk", answer: "open", asked: "2026-12-27", website: "https://www.northnorthants.gov.uk" },
  "north-somerset": { system: "moderngov", url: "https://n-somerset.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  nottinghamshire: { system: "cmis", url: "https://www.nottinghamshire.gov.uk/dms", answer: "open", asked: "2026-12-27" },
  "reigate-and-banstead": { system: "moderngov", url: "https://reigate-banstead.moderngov.co.uk", answer: "open", asked: "2026-12-27" },
  "south-gloucestershire": { system: "moderngov", url: "https://council.southglos.gov.uk", answer: "open", asked: "2026-12-27" },
  "west-northamptonshire": { system: "moderngov", url: "https://westnorthants.moderngov.co.uk", answer: "open", asked: "2026-12-27", website: "https://www.westnorthants.gov.uk" },
  "windsor-and-maidenhead": { system: "moderngov", url: "https://rbwm.moderngov.co.uk", answer: "open", asked: "2026-12-27" },

  // They said no.
  // Asked every night until the end of December 2026, and turned away every night: Hillingdon from 10 December, Anglesey from November.
  anglesey: { system: "moderngov", url: "https://democracy.anglesey.gov.wales", answer: "forbidden", asked: "2026-12-22" },
  // Read each day until 29 December 2026. Its firewall turned the daily run away on 31 December, and again the day after.
  belfast: { system: "moderngov", url: "https://minutes.belfastcity.gov.uk", answer: "forbidden", asked: "2027-01-01" },
  blaby: { system: "moderngov", url: "https://democracy.blaby.gov.uk", answer: "forbidden", asked: "2026-12-22" },
  bolsover: { system: "moderngov", url: "https://committees.bolsover.gov.uk", answer: "bot-check", asked: "2026-12-22" },
  braintree: { system: "cmis", url: "https://braintree.cmis.uk.com/braintree", answer: "robots", asked: "2026-12-27" },
  // This one, Denbighshire and Wrexham don't answer the pipeline at all. Their robots files were read from our website's own server.
  caerphilly: { system: "moderngov", url: "https://democracy.caerphilly.gov.uk", answer: "robots", asked: "2026-12-21" },
  cambridgeshire: { system: "cmis", url: "https://cambridgeshire.cmis.uk.com/ccc_live", answer: "robots", asked: "2026-12-27" },
  camden: { system: "moderngov", url: "https://camden.moderngov.co.uk", answer: "bot-check", asked: "2026-12-22" },
  cheltenham: { system: "moderngov", url: "https://democracy.cheltenham.gov.uk", answer: "bot-check", asked: "2026-12-22" },
  cherwell: { system: "moderngov", url: "https://modgov.cherwell.gov.uk", answer: "forbidden", asked: "2026-12-27" },
  "cheshire-east": { system: "moderngov", url: "https://moderngov.cheshireeast.gov.uk/ecminutes", answer: "forbidden", asked: "2026-12-27" },
  "cheshire-west-and-chester": { system: "moderngov", url: "https://cmttpublic.cheshirewestandchester.gov.uk", answer: "forbidden", asked: "2026-12-27" },
  colchester: { system: "cmis", url: "https://colchester.cmis.uk.com/colchester", answer: "robots", asked: "2026-12-27" },
  // Read each day until 29 December 2026, when it answered Owen's request for access with a no.
  cornwall: { system: "moderngov", url: "https://democracy.cornwall.gov.uk", answer: "in-writing", asked: "2026-12-29" },
  cotswold: { system: "moderngov", url: "https://meetings.cotswold.gov.uk", answer: "bot-check", asked: "2026-12-22" },
  denbighshire: { system: "moderngov", url: "https://moderngov.denbighshire.gov.uk", answer: "robots", asked: "2026-12-21" },
  derby: { system: "cmis", url: "https://democracy.derby.gov.uk", answer: "robots", asked: "2026-12-27" },
  "dorset-council": { system: "moderngov", url: "https://moderngov.dorsetcouncil.gov.uk", answer: "bot-check", asked: "2026-12-27", website: "https://www.dorsetcouncil.gov.uk" },
  dudley: { system: "cmis", url: "https://cmis.dudley.gov.uk/cmis5", answer: "robots", asked: "2026-12-27" },
  "east-hertfordshire": { system: "moderngov", url: "https://democracy.eastherts.gov.uk", answer: "robots", asked: "2026-12-27" },
  "east-suffolk": { system: "cmis", url: "https://eastsuffolk.cmis.uk.com/eastsuffolk", answer: "robots", asked: "2026-12-27", website: "https://www.eastsuffolk.gov.uk" },
  "forest-of-dean": { system: "moderngov", url: "https://meetings.fdean.gov.uk", answer: "bot-check", asked: "2026-12-27" },
  fylde: { system: "cmis", url: "https://fylde.cmis.uk.com/fylde", answer: "robots", asked: "2026-12-27" },
  halton: { system: "moderngov", url: "https://councillors.halton.gov.uk", answer: "robots", asked: "2026-12-27" },
  harborough: { system: "cmis", url: "https://cmis.harborough.gov.uk", answer: "robots", asked: "2026-12-25" },
  havering: { system: "moderngov", url: "https://democracy.havering.gov.uk", answer: "forbidden", asked: "2026-12-22" },
  hillingdon: { system: "moderngov", url: "https://modgov.hillingdon.gov.uk", answer: "forbidden", asked: "2026-12-22" },
  lancaster: { system: "moderngov", url: "https://committeeadmin.lancaster.gov.uk", answer: "bot-check", asked: "2026-12-27" },
  leeds: { system: "moderngov", url: "https://democracy.leeds.gov.uk", answer: "forbidden", asked: "2026-12-27" },
  newham: { system: "moderngov", url: "https://mgov.newham.gov.uk", answer: "robots", asked: "2026-12-22" },
  "north-ayrshire": { system: "cmis", url: "https://north-ayrshire.cmis.uk.com/north-ayrshire", answer: "robots", asked: "2026-12-27" },
  "north-lanarkshire": { system: "cmis", url: "https://northlanarkshire.cmis.uk.com/northlanarkshire", answer: "robots", asked: "2026-12-27" },
  renfrewshire: { system: "cmis", url: "https://renfrewshire.cmis.uk.com/renfrewshire", answer: "robots", asked: "2026-12-27" },
  "richmond-upon-thames": { system: "moderngov", url: "https://cabnet.richmond.gov.uk", answer: "robots", asked: "2026-12-27" },
  sefton: { system: "moderngov", url: "https://modgov.sefton.gov.uk", answer: "forbidden", asked: "2026-12-27" },
  "south-lanarkshire": { system: "cmis", url: "https://southlanarkshire.cmis.uk.com/southlanarkshire", answer: "robots", asked: "2026-12-27" },
  "south-staffordshire": { system: "cmis", url: "https://southstaffs.cmis.uk.com", answer: "robots", asked: "2026-12-27" },
  surrey: { system: "moderngov", url: "https://mycouncil.surreycc.gov.uk", answer: "forbidden", asked: "2026-12-27" },
  tewkesbury: { system: "moderngov", url: "https://minutes.tewkesbury.gov.uk", answer: "bot-check", asked: "2026-12-27" },
  walsall: { system: "cmis", url: "https://cmispublic.walsall.gov.uk/cmis", answer: "robots", asked: "2026-12-27" },
  wandsworth: { system: "moderngov", url: "https://democracy.wandsworth.gov.uk", answer: "robots", asked: "2026-12-22" },
  waverley: { system: "moderngov", url: "https://modgov.waverley.gov.uk", answer: "bot-check", asked: "2026-12-22" },
  "west-oxfordshire": { system: "moderngov", url: "https://meetings.westoxon.gov.uk", answer: "bot-check", asked: "2026-12-27" },
  wrexham: { system: "moderngov", url: "https://moderngov.wrexham.gov.uk", answer: "robots", asked: "2026-12-21" },

  // Nothing came back, or a fault did. The weekly census asks again.
  "bath-and-north-east-somerset": { system: "moderngov", url: "https://democracy.bathnes.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  bromley: { system: "moderngov", url: "https://cds.bromley.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "county-durham": { system: "moderngov", url: "https://democracy.durham.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  coventry: { system: "moderngov", url: "https://edemocracy.coventry.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  dacorum: { system: "moderngov", url: "https://democracy.dacorum.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "derry-city-and-strabane": { system: "moderngov", url: "https://meetings.derrycityandstrabanedistrict.com", answer: "no-answer", asked: "2026-12-27" },
  elmbridge: { system: "moderngov", url: "https://mygov.elmbridge.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  ipswich: { system: "moderngov", url: "https://democracy.ipswich.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "kingston-upon-hull": { system: "cmis", url: "https://cmis.hullcc.gov.uk/cmis", list: "CouncilanditsCommittees.aspx", answer: "no-answer", asked: "2026-12-27" },
  knowsley: { system: "moderngov", url: "https://councillors.knowsley.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  lambeth: { system: "moderngov", url: "https://moderngov.lambeth.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "mid-devon": { system: "moderngov", url: "https://democracy.middevon.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "newark-and-sherwood": { system: "moderngov", url: "https://democracy.newark-sherwooddc.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "newcastle-upon-tyne": { system: "moderngov", url: "https://democracy.newcastle.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "north-devon": { system: "moderngov", url: "https://democracy.northdevon.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "north-kesteven": { system: "moderngov", url: "https://democracy.n-kesteven.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "north-norfolk": { system: "moderngov", url: "https://modgov.north-norfolk.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "north-yorkshire": { system: "moderngov", url: "https://edemocracy.northyorks.gov.uk", answer: "no-answer", asked: "2026-12-27", website: "https://www.northyorks.gov.uk" },
  nottingham: { system: "moderngov", url: "https://committee.nottinghamcity.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "oadby-and-wigston": { system: "moderngov", url: "https://moderngov.oadby-wigston.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  oxfordshire: { system: "moderngov", url: "https://mycouncil.oxfordshire.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  stevenage: { system: "moderngov", url: "https://democracy.stevenage.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  stockport: { system: "moderngov", url: "https://democracy.stockport.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "tonbridge-and-malling": { system: "moderngov", url: "https://democracy.tmbc.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "welwyn-hatfield": { system: "moderngov", url: "https://democracy.welhat.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "west-lindsey": { system: "moderngov", url: "https://democracy.west-lindsey.gov.uk", answer: "no-answer", asked: "2026-12-27" },
  "west-suffolk": { system: "moderngov", url: "https://democracy.westsuffolk.gov.uk", answer: "no-answer", asked: "2026-12-27", website: "https://www.westsuffolk.gov.uk" },
  york: { system: "moderngov", url: "https://democracy.york.gov.uk", answer: "faulty", asked: "2026-12-27" },

  // They publish in a way of their own, and each page was opened to see that it leads to their meetings. Canterbury's home
  // page still leads to a ModernGov site that no longer exists.
  "amber-valley": { system: "other", url: "https://www.ambervalley.gov.uk/council/committees-and-meetings", answer: "open", asked: "2026-12-27" },
  "antrim-and-newtownabbey": { system: "other", url: "https://antrimandnewtownabbey.gov.uk/council/committees-meetings/", answer: "open", asked: "2026-12-27" },
  "ards-and-north-down": { system: "other", url: "https://www.ardsandnorthdown.gov.uk/Council-Meetings", answer: "open", asked: "2026-12-27" },
  "armagh-city-banbridge-and-craigavon": { system: "other", url: "https://abc.public-minutes.com/", answer: "open", asked: "2026-12-27" },
  "cannock-chase": { system: "other", url: "https://www.cannockchasedc.gov.uk/council/council-and-committees-minutes-reports-and-agendas", answer: "open", asked: "2026-12-27" },
  canterbury: { system: "other", url: "https://www.canterbury.gov.uk/councillors-and-meetings", answer: "open", asked: "2026-12-27" },
  "causeway-coast-and-glens": { system: "other", url: "https://www.causewaycoastandglens.gov.uk/council/minutes", answer: "open", asked: "2026-12-27" },
  chelmsford: { system: "other", url: "https://www.chelmsford.gov.uk/committee-meetings/", answer: "open", asked: "2026-12-27" },
  clackmannanshire: { system: "other", url: "https://www.clacks.gov.uk/council/meetings/", answer: "open", asked: "2026-12-27" },
  "dundee-city": { system: "other", url: "https://www.dundeecity.gov.uk/reports/calendar", answer: "open", asked: "2026-12-27" },
  "east-ayrshire": { system: "other", url: "https://www.east-ayrshire.gov.uk/MVC/Committees/Services/Index/0", answer: "open", asked: "2026-12-27" },
  "east-lothian": { system: "other", url: "https://www.eastlothian.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  "east-riding-of-yorkshire": { system: "other", url: "https://www.eastriding.gov.uk/council/committees/", answer: "open", asked: "2026-12-27" },
  "eilean-siar": { system: "other", url: "https://www.cne-siar.gov.uk/council-and-committees/committees", answer: "open", asked: "2026-12-27" },
  falkirk: { system: "other", url: "https://coins.falkirk.gov.uk/", answer: "open", asked: "2026-12-27" },
  "fermanagh-and-omagh": { system: "other", url: "https://fermanaghomagh.public-minutes.com/", answer: "open", asked: "2026-12-27" },
  hartlepool: { system: "other", url: "https://www.hartlepool.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  highland: { system: "other", url: "https://www.highland.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  inverclyde: { system: "other", url: "https://www.inverclyde.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  "lisburn-and-castlereagh": { system: "other", url: "https://www.lisburncastlereagh.gov.uk/council-and-performance/meetings-and-minutes", answer: "open", asked: "2026-12-27" },
  "mid-and-east-antrim": { system: "other", url: "https://www.midandeastantrim.gov.uk/council/council-and-committee-meetings", answer: "open", asked: "2026-12-27" },
  "mid-ulster": { system: "other", url: "https://www.midulstercouncil.org/your-council/council-committee-meetings", answer: "open", asked: "2026-12-27" },
  "mole-valley": { system: "other", url: "https://www.molevalley.gov.uk/councillors-decision-making", answer: "open", asked: "2026-12-27" },
  "north-east-lincolnshire": { system: "other", url: "https://www.nelincs.gov.uk/your-council/meetings", answer: "open", asked: "2026-12-27" },
  "nuneaton-and-bedworth": { system: "other", url: "https://www.nuneatonandbedworth.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  "orkney-islands": { system: "other", url: "https://www.orkney.gov.uk/council-and-democracy/meetings-and-events", answer: "open", asked: "2026-12-27" },
  pendle: { system: "other", url: "https://www.pendle.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  rossendale: { system: "other", url: "https://www.rossendale.gov.uk/meetings", answer: "open", asked: "2026-12-27" },
  rugby: { system: "other", url: "https://www.rugby.gov.uk/committees-meetings", answer: "open", asked: "2026-12-27" },
  "shetland-islands": { system: "other", url: "https://www.shetland.gov.uk/council-democracy/council/3", answer: "open", asked: "2026-12-27" },
  stafford: { system: "other", url: "https://www.staffordbc.gov.uk/committee-meetings", answer: "open", asked: "2026-12-27" },
  suffolk: { system: "other", url: "https://committeeminutes.suffolk.gov.uk/", answer: "open", asked: "2026-12-27" },
  "west-lothian": { system: "other", url: "https://coins.westlothian.gov.uk/", answer: "open", asked: "2026-12-27" },
  "wyre-forest": { system: "other", url: "https://www.wyreforestdc.gov.uk/your-council/councillors-committees-and-meetings/", answer: "open", asked: "2026-12-27" },
};

/** Whether a council has said no to our reading its meetings site. Where we hold its records from before, they stand as last read. */
export const saidNo = (id: string): boolean => CLEAR_NO.has(RECORDS_SITES[id]?.answer);

/** The page of a CMIS site that lists its committees. */
export const listPage = (s: RecordsSite): string => `${s.url}/${s.list ?? "Committees.aspx"}`;

/**
 * Councils whose own website turned the census away on 21 December 2026, by how. We don't know where most of them keep
 * their meetings, and we don't look for another way in.
 */
export const CLOSED_WEBSITES: Record<string, SiteAnswer> = Object.fromEntries([
  ...[
      "angus", "basildon", "boston", "breckland", "dumfries-and-galloway", "east-lindsey", "east-renfrewshire", "fenland", "fife", "glasgow-city",
      "great-yarmouth", "isle-of-wight", "new-forest", "newry-mourne-and-down", "norfolk", "north-east-derbyshire", "perth-and-kinross", "plymouth",
      "south-ayrshire", "south-hams", "south-holland", "south-tyneside", "sunderland", "torridge", "warrington", "west-berkshire", "west-devon",
      "wiltshire", "worcester", "wychavon",
  ].map((id) => [id, "bot-check"] as const),
  ...[
      "barking-and-dagenham", "devon", "east-cambridgeshire", "east-devon", "essex", "leicestershire", "redcar-and-cleveland", "stirling",
      "teignbridge", "trafford", "wealden",
  ].map((id) => [id, "forbidden"] as const),
]);
