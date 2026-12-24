/**
 * Topics that run across every council. An agenda item is filed under a topic
 * when its title, or the headline of our summary of it, uses one of the
 * topic's words. Matching is by word, so it is predictable and free; the site
 * says so wherever topics appear.
 *
 * Only the title and the headline count. Until December 2026 the whole
 * decision did too, and most of what that added was wrong: a decision on a
 * play area names the budget it is paid from, the road it is on and the
 * officer who will see to it.
 *
 * A wrong match is worse than a missed one. Before adding a word, read how
 * councils use it in their titles: "park" is mostly car parks and addresses,
 * "road" is mostly where something is, "adoption" is mostly of policies.
 */
export interface TopicDef {
  slug: string;
  en: string;
  cy: string;
  /** One plain sentence on what the topic covers. */
  noteEn: string;
  noteCy: string;
  /** Words that put an item under the topic. They are looked for in lower case. */
  words: RegExp[];
  /** Initials that do, in capitals only: "SEND" is a subject and "send" is a verb. */
  initials?: RegExp;
  /** Phrases that use one of the topic's words for something else. They are taken out first. */
  not?: RegExp;
  /** Words so general that they put an item here only when no other topic has it. */
  otherwise?: RegExp[];
}

export const TOPICS: TopicDef[] = [
  {
    slug: "budget",
    en: "Budget and council tax",
    cy: "Cyllideb a'r dreth gyngor",
    noteEn: "How the council raises and spends its money, including council tax, business rates, savings and the yearly accounts.",
    noteCy: "Sut mae'r cyngor yn codi ac yn gwario ei arian, gan gynnwys y dreth gyngor, ardrethi busnes, arbedion a'r cyfrifon blynyddol.",
    words: [
      /\bbudget/,
      /\bcouncil tax\b/,
      /\bbusiness rates?\b|\bnon[- ]domestic rat(es?|ing)\b/,
      /\bmedium[- ]term financ/,
      /\bcapital (programme|strategy|investment|monitoring|outturn|receipts|spending|expenditure|report|update)\b/,
      /\brevenue (and|&) capital\b|\bcapital (and|&) revenue\b|\brevenue (monitoring|outturn|estimates|forecast|report|update)\b/,
      /\bout-?turn\b/,
      /\bfinanc(e|ial) (and performance |performance )?(report|update|monitoring|position|outlook|forecast|strategy|plan|planning|recovery|resilience|sustainability|statements?|challenges?|settlement|health ?check|progress)\b|\bfinancial performance\b|\bfinance (and|&) performance\b|\bperformance (and|&) finance\b/,
      /\bstatements? of accounts\b|\b(audited|annual|final|draft) accounts\b/,
      /\btreasury (management|strategy|performance|report|update)\b/,
      /\bfees (and|&) charges\b|\breview of (fees|charges)\b/,
      /\bsavings\b/,
      /\breserves (strategy|policy|review|position)\b|\b(revenue|use of|review of|general|earmarked) reserves\b/,
      /\bprecepts?\b/,
      /\bwrite[- ]offs?\b|\b(bad|irrecoverable|corporate|uncollectible) debts?\b|\bdebt (recovery|collection|monitoring|management)\b|\bdeficit (recovery|reduction|management)\b/,
      /\b(local government|provisional|funding) (finance )?settlement\b|\bfair funding\b|\bexceptional financial support\b|\bsection 114\b/,
    ],
    initials: /\bMTF[SP]\b|\bNNDR/,
    not: /\b(budget (and|&) policy|policy (and|&) budget) framework\b|\bcarbon budgets?\b/,
  },
  {
    slug: "housing",
    en: "Housing",
    cy: "Tai",
    noteEn: "Council homes, social and affordable housing, homelessness and private renting.",
    noteCy: "Tai cyngor, tai cymdeithasol a fforddiadwy, digartrefedd a rhentu preifat.",
    words: [
      /\bhousing\b/,
      /\bhomeless|\brough sleep/,
      /\b(affordable|council|social|empty|starter|second|supported|rented|healthy) homes?\b|\bnew homes\b|\bcouncil houses?\b|\bhome ownership\b/,
      /\btenan(ts?|cy|cies)\b|\bleaseholders?\b|\blandlords?\b/,
      /\brenters?\b|\brent (setting|increases?|convergence|levels?|proposals|policy|arrears)\b|\brents? (and|&) service charges?\b|\bprivate rent/,
      /\b(houses?|homes?) (in|of) multiple occup/,
      /\b(temporary|supported|exempt|sheltered) accommodation\b|\bsheltered schemes?\b|\bextra care\b/,
      /\bawaab|\bdamp (and|&) mould\b|\bcladding\b|\btower blocks?\b|\ballocations (policy|scheme)\b/,
      /\bdisabled facilities\b|\bhome adaptations\b|\baids (and|&) adaptations\b/,
      /\bresponsive repairs\b|\bvoids\b|\bright to buy\b|\bregistered providers?\b/,
      /\b(selective|additional|landlord|discretionary|hmo)( property| hmo)? licensing\b/,
      /\bgypsy\b|\btravellers\b|\btraveller (sites?|pitch)/,
    ],
    initials: /\bHMOs?\b|\bHRA\b/,
    not: /\bcorporate landlord\b|\b(farm|agricultural|business|commercial|shop|market) tenan(ts?|cy|cies)\b|\btenancy at will\b|\blandlord and tenant act\b|\bbusiness cent(re|er) tenants\b/,
  },
  {
    slug: "schools",
    en: "Schools and education",
    cy: "Ysgolion ac addysg",
    noteEn: "Schools, nurseries and early years, school places and buildings, support for pupils with special or additional needs, and teaching in Welsh or Gaelic.",
    noteCy: "Ysgolion, meithrinfeydd a'r blynyddoedd cynnar, lleoedd ysgol ac adeiladau, anghenion dysgu ychwanegol ac addysg cyfrwng Cymraeg.",
    words: [
      /\bschools?\b|\bysgol\b/,
      /\beducation(al)?\b|\badult (and community )?learning\b/,
      /\badditional (learning|support) needs\b|\b(additional learning|alternative) provision\b/,
      /\b(welsh|gaelic)[- ]medium\b/,
      /\bcommunities for learning\b|\blearning estate\b/,
      /\bpupils?\b|\bhead ?teachers?\b|\bteachers\b|\bteaching (staff|assistants?)\b/,
      /\bacademies\b|\bacademisation\b|\bacademy (trusts?|update|conversion|orders?)\b/,
      /\bnursery (schools?|places?|provision|class(es)?)\b|\bday nurser(y|ies)\b/,
      /\bearly years\b|\bchild ?care\b|\bchildminders?\b|\bbest start\b/,
      /\blocal authority governors?\b|\bappointment of governors\b/,
      /\bofsted\b|\bestyn\b/,
      /\battainment\b|\bexam results\b|\bgcses?\b/,
      /\bagreed syllabus\b|\bsacre (annual|action|development|improvement|report)\b/,
    ],
    initials: /\bSEND?\b|\bSENDIAS|\bALN\b|\bEHCPs?\b|\bDSG\b|\bNEET\b/,
    not: /\bschool (lane|road(?! safety)|street|hill|close|house|walk|green)\b|\bformer [^,;:()]{0,40}\bschool\b|\bofsted[- ]registered\b/,
  },
  {
    slug: "planning",
    en: "Planning and development",
    cy: "Cynllunio a datblygu",
    noteEn: "Planning applications and appeals, the local plan or local development plan, and what can be built where.",
    noteCy: "Ceisiadau ac apeliadau cynllunio, y cynllun datblygu lleol a beth all gael ei adeiladu ble.",
    words: [
      /\bplanning\b/,
      /\blocal (development )?plans?\b|\bneighbourhood (development )?plans?\b|\blocal place plans?\b|\bspatial (development )?(strategy|framework|plan)\b/,
      /\bsection 106\b|\bs\.? ?106\b|\binfrastructure levy\b|\binfrastructure funding statement\b|\bauthority monitoring report\b/,
      /\bapplication (no|number|ref(erence)?)\b|\breserved matters\b|\bprior approval\b|\bproposal of application notice\b/,
      /\bconservation areas?\b|\blisted buildings?\b|\bstatement of community involvement\b/,
      /\bchange of use\b|\berection of\b|\bdwelling ?houses?\b/,
      /\bdevelopment (management|control|consent order|corporation|brief)\b/,
      /\bgreen ?belt\b|\bgrey belt\b|\bbrownfield\b/,
      /\barticle 4 (direction|for)\b/,
      /\bmaster ?plans?\b|\bdesign code\b/,
      /\btree preservation orders?\b|\bappeals? decisions?\b/,
      /\bland (supply|availability)\b|\bsettlement (hierarchy|boundar)/,
    ],
    initials: /\bR?LDPs?\b|\bCIL\b|\bSPDs?\b|\bNPPF\b|\bNSIPs?\b|\bTPOs?\b/,
    // Planning of other kinds: money, staff, school places, Scotland's community planning partnerships.
    not: /\b(financial|budget|capital|investment|business|service|workforce|resource|succession|community|emergency|contingency|winter|surge|forward|future|places?|school|work|action|programme|transport|induction|vision|care|health|event|recovery|project|pressures) planning\b|\bplanning (for|gateway|programme)\b|\b(fire|rescue|police|policing) local plan\b/,
  },
  {
    slug: "social-care",
    en: "Social care",
    cy: "Gofal cymdeithasol",
    noteEn: "Care for older and disabled people, carers, children's services and safeguarding.",
    noteCy: "Gofal i bobl hŷn a phobl anabl, gofalwyr, gwasanaethau plant a diogelu.",
    words: [
      /\bsocial (care|services|work|workers?)\b/,
      /\bchildren'?s'? (services|homes?|trust)\b|\badult'?s?'? (services|care)\b/,
      /\bsafeguarding\b|\bchild protection\b|\bchild sexual (exploitation|abuse)\b/,
      /\b(care|nursing) homes?\b|\b(residential|domiciliary|home|kinship|respite|extra) care\b|\bhomecare\b|\bcare at home\b|\bhome support\b|\b(supported|independent) living\b/,
      /\bcare leavers?\b|\bcorporate parent|\blooked[- ]after\b|\bchildren (looked after|in (our )?care)\b|\bcare[- ]experienced\b/,
      /\bfoster(ing)?\b|\bspecial guardianship\b|\badoption (agency|service|panel|report)\b/,
      /\bcarers?\b/,
      /\bbetter care fund\b|\bintegration joint board\b|\bday (centres?|opportunities)\b|\bdirect payments\b|\breablement\b|\bcare governance\b|\bshort ?breaks\b|\btechnology[- ]enabled care\b|\btelecare\b|\bcommunity equipment\b/,
      /\bdementia\b|\bautis(m|tic)\b|\blearning disabilit|\bolder people\b|\belderly (persons?|people)\b|\bageing well\b/,
      /\bfamilies first\b|\bfamily (hubs?|help|support|services)\b|\bregional partnership board\b|\bcqc\)? (local authority|assessment|assurance)\b/,
    ],
    initials: /\bIJB\b|\bHSCP\b|\bBCF\b/,
  },
  {
    slug: "transport",
    en: "Roads and transport",
    cy: "Ffyrdd a thrafnidiaeth",
    noteEn: "Roads, potholes, parking, buses, trains, cycling, footpaths and speed limits.",
    noteCy: "Ffyrdd, tyllau, parcio, bysiau, trenau, beicio, llwybrau troed a chyfyngiadau cyflymder.",
    words: [
      /\bhighways?\b/,
      /\btransport(ation)?\b|\blocal implementation (plan|programme)\b/,
      /\bparking\b|\bcar parks?\b|\bpark (and|&) ride\b/,
      /\bbus(es)?\b|\brail(ways?)?\b|\bbranch line\b|\btrains?\b|\btrams?\b/,
      /\bcycling\b|\bcycle (lanes?|routes?|paths?|tracks?|hire|hangars?|network|and pedestrian)\b|\bcycleways?\b|\be-?(bikes?|scooters?)\b/,
      /\bactive travel\b|\b(liveable|low[- ]traffic) neighbourhoods?\b/,
      /\bspeed (limits?|reductions?|cameras?)\b|\b20 ?mph\b/,
      /\btraffic\b|\b(waiting|loading) (and (un)?loading )?(at any time )?restrictions?\b|\bno waiting\b|\bprohibition of (waiting|driving)\b|\bone[- ]way\b/,
      /\broads\b|\broad (safety|works|closures?|maintenance|schemes?|improvements?|network|layout|adoption|repairs?|resurfacing|markings?)\b|\b(link|relief|ring|distributor|trunk|unadopted) road\b|\bbypass\b/,
      /\bpotholes?\b|\bresurfacing\b|\bcarriageways?\b|\bfootways?\b|\bpavements?\b|\bfootbridges?\b/,
      /\bfootpaths?\b|\bbridleways?\b|\bbyways?\b|\brights of way\b|\bpublic paths?\b|\bdefinitive map\b/,
      /\belectric vehicles?\b|\bvehicle charging\b|\bcharge ?points?\b|\bpavement charging\b/,
      /\bstreet ?light(s|ing)\b|\bstreet ?works\b/,
      /\broundabouts?\b|\bjunction improvements?\b|\b(pedestrian|zebra|puffin|toucan|level) crossings?\b/,
      /\bwinter (service|maintenance|gritting|salting)\b|\bgritting\b/,
      /\bblue badges?\b|\bconcessionary (travel|fares?)\b|\bcongestion\b/,
    ],
    initials: /\b[AB][1-9]\d{2,3}\b|\bthe [AM]\d{1,2}\b|\bTROs?\b|\bLEVI\b|\bLEZ\b|\bLTNs?\b|\bHGVs?\b|\bEVs?\b/,
    not: /\bpavement licen[cs]\w*|\brailway (street|road|terrace|cottages?|hotel|arms|inn|tavern)\b/,
  },
  {
    slug: "waste",
    en: "Waste and recycling",
    cy: "Gwastraff ac ailgylchu",
    noteEn: "Bin collections, recycling, household waste sites, litter and fly-tipping.",
    noteCy: "Casgliadau biniau, ailgylchu, safleoedd gwastraff y cartref, sbwriel a thipio anghyfreithlon.",
    words: [
      /\bwaste\b/,
      /\brecycl/,
      /\bbins?\b/,
      /\blitter/,
      /\bfly[- ]?tip/,
      /\bstreet (cleansing|cleaning|cleanliness)\b|\bcleansing services?\b|\benvironmental (enforcement|offences)\b/,
      /\brefuse (collections?|vehicles?|service|freighters?)\b/,
      /\blandfill\b|\bincinerat|\bgraffiti\b/,
    ],
    initials: /\bHWRCs?\b|\bRCVs?\b/,
    not: /\bgrit bins?\b|\bwaste (road|water)\b/,
  },
  {
    slug: "climate",
    en: "Climate and nature",
    cy: "Hinsawdd a natur",
    noteEn: "Climate change, net zero, flooding, energy, air quality, nature, parks and green spaces.",
    noteCy: "Newid hinsawdd, sero net, llifogydd, ynni, ansawdd aer, natur, parciau a mannau gwyrdd.",
    words: [
      /\bclimate\b/,
      /\bnet[- ]zero\b|\bcarbon\b|\bdecarboni[sz]|\bgreenhouse gas\b|\bemissions\b/,
      /\bflood(s|ed|ing)?\b/,
      /\bbiodiversity\b|\becolog(y|ical)\b|\bwildlife\b|\brewild|\bfor nature\b|\bnature (recovery|reserves?|conservation|strategy|emergency|network|restoration)\b/,
      /\brenewables?\b|\bsolar\b|\bwind (farms?|turbines?|power)\b|\b(community|clean|green|local area|decentralised) energy\b|\benergy (strategy|efficien(cy|t)|survey|plan|projects?|consumption|network|generation|storage)\b/,
      /\bretrofit|\binsulation\b|\bheat (networks?|pumps?|resilience)\b|\b(district|communal) heating\b|\bextreme heat\b|\bheat ?waves?\b|\bdrought\b/,
      /\bair quality\b|\bclean air\b|\bsmoke control\b/,
      /\bcoast(al)? (defences?|erosion|protection|management|change)\b|\bshoreline\b|\bsea (walls?|defences?)\b/,
      /\bwater quality\b|\bsewage\b|\bpollution\b|\bwater resources\b|\bchalk streams?\b/,
      /\bparks\b|\b(country|public|national|regional|city|community|pocket) park\b|\bpark (improvements?|management|strategy|restoration|regeneration)\b/,
      /\bgreen ?(spaces?|infrastructure|flag)\b|\bopen spaces?\b|\ballotments?\b|\bgrounds maintenance\b|\bgrass cutting\b/,
      /\btrees?\b|\bwoodlands?\b|\bhedgerows?\b|\bnational landscapes?\b|\bnatural environment\b/,
      /\benvironmental sustainability\b|\benvironment(al)? (strategy|act|improvement plan)\b|\bsustainability (strategy|plan|action|report)\b/,
    ],
    initials: /\bLNRS\b/,
    not: /\b(car|caravan|business|science|retail|industrial|enterprise|commercial|technology|office|holiday|skate|lorry|coach) parks?\b|\bparks? (and|&) ride\b|\b(economic|political|financial|funding|current) climate\b|\bwildlife and countryside act\b|\benergy from waste\b/,
  },
  {
    slug: "economy",
    en: "Economy and town centres",
    cy: "Yr economi a chanol trefi",
    noteEn: "Jobs, skills, business support, regeneration, town and city centres, markets and tourism.",
    noteCy: "Swyddi, sgiliau, cymorth i fusnesau, adfywio, canol trefi a dinasoedd, marchnadoedd a thwristiaeth.",
    words: [
      /\bregeneration\b/,
      /\b(town|city|village) cent(re|er)s?\b/,
      /\bhigh streets\b|\bhigh street (strategy|fund|rental|auctions?|recovery|improvements?)\b/,
      /\beconom(y|ies|ic)\b/,
      /\bshared prosperity\b|\blevelling up\b|\bpride in place\b|\btowns fund\b|\b(towns?|city|region|growth) deals?\b/,
      /\bfreeports?\b|\b(investment|enterprise) zones?\b|\binward investment\b/,
      /\b(local|regional|inclusive|economic) growth\b|\bgrowth (plan|strategy|fund|hub)\b/,
      /\btouris[mt]\b|\bvisitor (economy|levy)\b/,
      /\bbusiness (support|improvement districts?|growth|grants?)\b|\bsmall business/,
      /\bemployment (support|land|and skills|hub|opportunities|programmes?|services?|strategy)\b|\bemployability\b|\bunemploy|\bapprentice|\b(into|youth) employment\b|\bemployment,? (and )?skills\b|\bconnect to work\b|\bget [a-z]+ working\b/,
      /\bskills (plan|strategy|fund|hub|partnership|programme|and (business|employment))\b|\b(adult|strategic|regional|economic) skills\b/,
      /\bcommunity wealth building\b|\bbroadband\b/,
      /\b(indoor|street|town|covered|christmas|farmers'?) markets?\b|\bmarkets (strategy|policy|review|update)\b|\bmarket (hall|traders?|restoration|stalls?)\b/,
    ],
    initials: /\bUKSPF\b/,
    not: /\bcircular economy\b|\beconomic crime\b|\bsocio-economic\b/,
  },
  {
    slug: "leisure-culture",
    en: "Leisure, libraries and culture",
    cy: "Hamdden, llyfrgelloedd a diwylliant",
    noteEn: "Leisure centres, sport and play, libraries, museums, arts, events, community centres and languages such as Welsh and Gaelic.",
    noteCy: "Canolfannau hamdden, chwaraeon a chwarae, llyfrgelloedd, amgueddfeydd, y celfyddydau, digwyddiadau, canolfannau cymunedol a'r Gymraeg.",
    words: [
      /\bleisure\b|\blibrar(y|ies)\b|\bmuseums?\b|\barchives?\b|\bgaller(y|ies)\b|\btheatres?\b/,
      /\bthe arts\b|\barts (and|&|centres?|sector|council|strategy|development)\b|\bpublic art\b|\bart gallery\b/,
      /\bcultur(e|al)\b|\bheritage\b/,
      /\bfestivals?\b|\bcarnivals?\b|\b(major|cultural|community|public|civic|outdoor|summer|winter) events?\b|\bevents? (policy|plan|programme|strategy|grants?|guide)\b/,
      /\bwelsh language\b|\bgaelic\b|\birish language\b|\bscots language\b/,
      /\bsports?\b|\bswimming\b|\blidos?\b|\bphysical activity\b|\bfootball\b|\btennis\b|\bpadel\b|\bgolf course\b|\brecreation grounds?\b|\bice rinks?\b/,
      /\bplaying (fields?|pitch(es)?)\b|\bplay (areas?|parks?|spaces?|strategy|sufficiency|equipment|provision)\b|\bplaygrounds?\b|\bskate ?parks?\b|\bpump tracks?\b/,
      /\bcommunity (centres?|halls?)\b|\bvillage halls?\b/,
    ],
    not: /\b(organisational|workplace|corporate|council|working|safety|learning) culture\b|\bpeople (and|&) culture\b|\bculture (change|and inclusion|and values|of)\b|\bgaelic[- ]medium\b|\bheritage (school|assets?)\b|\bsports bar\b/,
  },
  {
    slug: "community-safety",
    en: "Community safety and licensing",
    cy: "Diogelwch cymunedol a thrwyddedu",
    noteEn: "Crime and policing, anti-social behaviour, domestic abuse, fire and rescue, trading standards, and licences for pubs, taxis and events.",
    noteCy: "Troseddu a phlismona, ymddygiad gwrthgymdeithasol, cam-drin domestig, tân ac achub, safonau masnach, a thrwyddedau ar gyfer tafarndai, tacsis a digwyddiadau.",
    words: [
      /\blicen[cs](es?|ed|ing)\b|\btemporary event notices?\b/,
      /\btaxis?\b|\bhackney carriages?\b|\bprivate hire\b/,
      /\bcommunity safety\b|\bsafer (communities|neighbourhoods|streets)\b|\bsafer [a-z-]+ (partnership|board|report|plan|strategy|executive)\b|\banti[- ]?social\b|\bpublic spaces? protection\b/,
      /\bcrimes?\b|\bpolic(e|ing)\b|\bviolence\b|\bdomestic abuse\b|\bmodern slavery\b|\byouth (justice|offending)\b|\bclear,? hold,? (and )?build\b/,
      /\bterrorism\b|\bextremism\b|\bmartyn'?s law\b|\bprevent (duty|strategy|programme)\b|radicalisation\b|\bstop (and|&) search\b|\balley ?gat(e|es|ing)\b/,
      /\btrading standards\b|\bfood (safety|hygiene|standards)\b|\benvironmental health\b|\bpublic protection\b|\banimal (welfare|health)\b|\bstreet trading\b|\bgambling\b|\bdog (fouling|control)\b/,
      /\bfire (and|&) rescue\b|\bfire (service|authority|standards)\b|\bfirefighters?\b|\bemergency planning\b|\bcivil contingenc/,
    ],
    initials: /\bCCTV\b|\bPSPOs?\b|\bASB\b|\bVAWG\b/,
    // Licences to rent a home out are filed under housing, and licences to occupy a building or use software nowhere.
    not: /\b(houses? (in|of) multiple occupation|hmo|premises to let) licen[cs]\w*|\b(selective|additional|landlord|discretionary|property|supported housing)( property| hmo)? licensing\b|\blicen[cs]es? to (occupy|use|assign|alter)\b|\b(software|microsoft|oracle|driving|pro|enterprise) licen[cs]\w*|\bcrime (and|&) disorder act\b|\btaxi (open )?framework\b/,
  },
  {
    slug: "council-running",
    en: "How the council is run",
    cy: "Sut mae'r cyngor yn cael ei redeg",
    noteEn: "The constitution, councillors' conduct and allowances, elections, audit, risk, performance, complaints and reorganisation.",
    noteCy: "Y cyfansoddiad, ymddygiad a lwfansau cynghorwyr, etholiadau, archwilio, risg, perfformiad, cwynion ac ad-drefnu.",
    words: [
      /\bconstitution(al)?\b|\bscheme of (delegation|governance)\b|\bprocedure rules\b|\bfinancial regulations\b|\bstanding orders\b/,
      /\b(contract|finance|cabinet|executive|committee|council) (rules|procedures)\b|\brules of procedure\b/,
      /\bcodes? of conduct\b|\bethical (framework|standards)\b|\bstandards (regime|framework|hearings?)\b/,
      /\b(member|councillor)s?'?s?'? (allowances?|standards|conduct|training|development|induction|complaints?)\b|\ballowances scheme\b|\bremuneration (panel|report)\b/,
      /\baudit(s|ed|ors?|ing)?\b/,
      /\b(annual|corporate|community) governance\b|\bgovernance (statement|framework|review|arrangements)\b/,
      /\bcorporate (plan|strategy|risks?|complaints)\b|\bcouncil plan\b|\bself[- ]assessment\b|\bpeer challenge\b|\bbest value\b/,
      /\brisk (register|management)\b|\bstrategic risks?\b/,
      /\bcomplaints?\b|\bombudsman\b/,
      /\bfraud\b|\bwhistleblowing\b|\bbribery\b|\bmoney laundering\b|\binvestigatory powers\b|\bfreedom of information\b|\binformation governance\b|\bsenior information risk owner\b|\bdata protection\b/,
      /\bpolling (districts?|places?|stations?)\b|\belectoral\b|\bboundary (review|commission)\b|\b(local|parish|district|borough|county|city|mayoral|by)[- ]elections?\b|\belections act\b/,
      /\bpolitical (balance|proportionality)\b|\bproportionality\b|\boutside bodies\b|\b(committee|cabinet) (membership|appointments?|places|seats|structures?|portfolios?|annual report|terms of reference)\b|\bindependent (co-opted )?(members?|persons?)\b/,
      /\b(committee|review of) effectiveness\b|\beffectiveness of (the )?committee\b|\bannual report of (the )?(chair of )?(the )?committee\b|\bannual (overview (and|&) )?scrutiny report\b|\bscrutiny annual report\b/,
      /\bchanges? (in|to) (the )?(committee )?membership\b|\bappointments? (of [a-z ]{0,30}?)?to (the )?(committees?|outside bodies)\b/,
      /\blocal government reorgani[sz]ation\b|\bdevolution\b/,
      /\bpay policy\b|\bpay gap\b|\bhr polic(y|ies)\b|\bsenior management\b/,
    ],
    initials: /\bRIPA\b|\bLGR\b|\bGDPR\b/,
    not: /\b(under|with|pursuant to|by) (the )?([\w']+ ){0,3}(standing orders|procedure rules|scheme of delegation)\b|\b(under|accordance with|pursuant to|set out in|required by)\b[^:;]{0,120}?\bconstitution\b|\b(flood|fire|erosion|climate|nature) risks?( management| register)?\b|\bconstitution (street|road|hill)\b|\b(suicide|clinical|energy|skills|environmental|equality|condition) audits?\b/,
    otherwise: [
      /\bperformance (report(s|ing)?|monitoring|management|indicators?|framework|data|dashboard|update|review|and)\b|\b(council|corporate|quarterly|annual|quarter \w+|q\d) performance\b/,
      /\bprocurement (strategy|policy|plan|rules|report)\b/,
      /\bterms of reference\b/,
      /\bgovernance\b/,
      /\bmonitoring officer\b/,
      /\brisk assurance\b|\bassurance (framework|map)\b/,
      /\bworkforce (strategy|plan|report|policy|data|profile|update)\b/,
    ],
  },
];

export const TOPIC_BY_SLUG = new Map(TOPICS.map((t) => [t.slug, t]));

/** Routine business, which gets no topic whatever it names. */
const ROUTINE = [
  /^(apologies|minutes?(?! \d)|(approval|confirmation) of (the )?(previous )?minutes|urgent (business|items?)|any other|chair(man|person)?'?s (announcements?|communications?)|(forward )?work programme|public questions|questions under)\b/,
  /\bdeclarations? (under|in accordance)\b|\bnote on interests\b/,
  /\b(declarations?|disclosures?|declare) (of |any )*(members?'? )?((disclosable|registerable|pecuniary|personal|prejudicial|financial|other|and|or|&|\/) ?)*interests?\b/,
  /\bminutes? of (the |a )?(\w+ ){0,3}meetings?\b|\bminutes of\b|\bthe minutes\b|\bdraft minutes\b/,
  /\b(scrutiny|committee|panel|board|forward) work (programme|plan)\b/,
  /\b(exclusion of|exclude) (the )?(press|public)\b|\bdate( and time)? of (the )?next( \w+)? meeting\b|\bany other (urgent )?business\b|\burgent (a )?nature\b/,
];

/** One person's case, often named by their initials: a child's school transport appeal, a driver's licence. Nobody follows a topic for these. */
const ONE_PERSONS_CASE =
  /\b(transport|admissions?|exclusions?|placings?) appeal\b(?! (panel|process|procedure|report|arrangement|polic|outcome|update|hearings?\b))|\b(driver|vehicle|operator)('?s|s')?( \([a-z]+\))? licen[cs]e\b(?! (fees?|polic|condition|standard|test|requirement|scheme|charge|holders?\b|type|period|duration))|\bdriver application\b|\bfit and proper person\b/;

/** The staff pension fund has its own accounts, risks and audit, and none of these topics is about it. */
const PENSION_FUND = /\bpensions?\b|\blgps\b/;

/** What nearly every planning application mentions: its parking, its trees, its place on a road. */
const WITH_ANY_BUILDING = /\bplay (areas?|spaces?)\b|\b(hedges?|hedgerows?|landscaping)\b|\b(car|cycle|coach|disabled|visitor)? ?parking\b|\bcar parks?\b|\bcycle (stores?|storage)\b|\bhighway works\b|\bfoot(paths?|ways?)\b|\bcycleways?\b|\btrees?\b|\bopen spaces?\b|\bcommercial leisure\b|\b(north|south|east|west|rear|adjacent|adjoining|opposite|next)( of| to)? (the )?[^,;:()]*?\bschool\b/g;

/** A council's own number for a planning application: 25/01893/OUT, DM/26/0454, LA04/2026/0030/F. */
const APPLICATION_NUMBER =
  /\b\d{2,4}\/\d{3,6}\/[A-Z]{1,8}\d?\b|\b[A-Z]{1,6}(\d{2})?\/(20)?2\d\/\d{3,6}\b|\b[A-Z]{2,4}-20\d\d-\d{4,6}\b|\b(PA)?2\d\/0\d{3,4}\b(?! - (?!land))|\b20\d\d\/(?!20\d\d)\d{4}\b|\b\d{2}\/20\d\d\/\d{4}\b|\b[A-Z]{1,3}20\d\d\/\d{4,5}\b|\b\d{2}-\d{4,5}-[A-Z]{2,5}\b|\b(FUL|OUT|RES|HOU|LBC)\/\d{5,6}\/\d{2}\b|\b\d{5,6}\/[A-Z]{2,3}\/20\d\d\b/;

/** Who is taken on to run the council's services, whichever services those are. */
const SENIOR_POST = /\b(appointment|recruitment|shortlisting|interviews?)\b[^;()]{0,40}\b(directors?|chief (officer|executive)|head of|monitoring officer|section 151)\b/;

/** An application for a licence is about the licence, whatever the place is called: The Old Library, Probus School Filling Station. */
const LICENCE_APPLICATION = /\b(premises|entertainment|street trading) licen[cs]es?\b|\bclub premises certificates?\b|\btemporary event notices? (application|-)/;

/** Any other number with a stroke in it, which at a planning committee is an application's: 26/P/00893, 0/53451. Years are not. */
const NUMBER_WITH_STROKE = /\b(?!20\d\d\/(20)?\d\d\b)[A-Z\d]{1,8}\/[A-Z\d/]*\d{3,}\b/;

/** A place or an application, which is all that the title of an application often says: "68 Fenchurch Street, EC3M 4BR". */
const PLACE =
  /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b|\b\d+[a-z]? [\w' ]+ close\b|\b(street|road|lane|avenue|drive|crescent|terrace|grove|gardens|mews|wharf|farm|cottage|land (at|to|off|on|adj|adjacent|adjoining|between|rear|north|south|east|west))\b|\bapplications?\b/i;

/** Committees and offices are named after what they look after. "Report of the Director of Housing" says who wrote it, not what it is about. */
const COMMITTEE = /\b(?:(?!(?:of|from|by|to|for|the|at|on|with|in)\b)[\w'&][\w',/.-]* ){0,12}?(?:sub-?)?committees?\b/g;
const OFFICE = /\b(?:cabinet|executive|lead|shadow) (?:member|councillor)s?\b[^-:;()\n]*|\bportfolio holder\b[^-:;()\n]*|\b(?:director|head|officer|manager)s?(?: of| for|:|,) [^-;()\n]*?(?= upon\b| on\b| - |[;()\n]|$)/g;

/** A title as it is compared: plain quotes and dashes, and single spaces. */
const tidy = (text: string) =>
  text
    .replace(/[’‘`]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

function isAbout(topic: TopicDef, lower: string, asWritten: string): boolean {
  if (topic.initials?.test(asWritten)) return true;
  if (!topic.words.some((w) => w.test(lower))) return false;
  if (!topic.not) return true;
  const rest = lower.replace(new RegExp(topic.not.source, "g"), " ");
  return topic.words.some((w) => w.test(rest));
}

/**
 * The topics a piece of council business belongs to, by its title and the headline of its summary. `committee` is
 * the one that took it, which matters only where a title gives an address and no more: at a planning committee that
 * is a planning application, at a licensing committee a licence.
 */
export function topicsFor(title: string, headline?: string | null, committee?: { kind?: string | null; name?: string | null }): string[] {
  const named = tidy(title);
  const first = named.toLowerCase();
  if (ROUTINE.some((r) => r.test(first)) || PENSION_FUND.test(first) || ONE_PERSONS_CASE.test(first)) return [];
  if (LICENCE_APPLICATION.test(first)) return ["community-safety"];
  if (SENIOR_POST.test(first)) return ["council-running"];
  const written = headline ? `${named}\n${tidy(headline)}` : named;
  let lower = written.toLowerCase().replace(COMMITTEE, "committee");
  const atPlanning = committee?.kind === "planning";
  const application = APPLICATION_NUMBER.test(named) || /\bplanning (application|permission)\b/.test(first) || (atPlanning && NUMBER_WITH_STROKE.test(named));
  if (application) lower = lower.replace(WITH_ANY_BUILDING, " ");
  const withoutOffices = lower.replace(OFFICE, " ");
  const under = (text: string) => TOPICS.filter((t) => (application && t.slug === "planning") || isAbout(t, text, written));
  let found = under(withoutOffices);
  // Where the title names an office and nothing else, as an update from a Cabinet member does, the office says what it is about.
  if (!found.length) {
    const byOffice = under(lower);
    if (byOffice.length < 3) found = byOffice;
  }
  if (!found.length) found = TOPICS.filter((t) => t.otherwise?.some((w) => w.test(withoutOffices)));
  if (!found.length && PLACE.test(named)) {
    if (atPlanning) return ["planning"];
    if (/\blicensing\b/i.test(committee?.name ?? "")) return ["community-safety"];
  }
  return found.map((t) => t.slug);
}
