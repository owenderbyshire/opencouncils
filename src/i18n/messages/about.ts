import { defineMessages } from "../server";

export const aboutMessages = defineMessages({
  en: {
    title: "About OpenCouncils",
    lede: "We make the public records of the UK's councils easy to follow: who runs each council, what it is deciding and what the watchdogs say. Independent, free and run on public data.",
    sections: [
      {
        title: "Where the information comes from",
        body: [
          "Every council publishes its meetings, agendas, reports and minutes. Many use a committee system called ModernGov, which also offers the same information as open data. We read that data every day. For a few councils on a system called CMIS, we read the lists of meetings, committees and councillors from its pages. For two of them, Norwich and Warwick, we read the agendas, papers and minutes too.",
          "Councillors, wards, committees, meeting dates, attendance and the papers for each meeting come straight from the council. Nothing is estimated. Where we hold nothing, we say so.",
          "Two things are read from pages on a council's own website instead: the posts its Cabinet members hold, where the open data doesn't give them, and its list of the decisions it plans to take. We read these openly, under our own name.",
        ],
      },
      {
        title: "How the summaries are written",
        body: [
          "Councils don't publish a word-for-word record of what is said in meetings. Instead they publish minutes: a short official record of what each meeting decided. Once the minutes are out, we use AI to explain each decision and the reasons given for it in plain English. Before then, for the main meetings, the summary explains what the reports on the agenda propose, and says plainly that nothing has been decided yet.",
          "Many councils publish the decisions on their own first, a few days after a meeting. Where they do, the meeting's page gives them word for word until the minutes come.",
          "The AI is given only that meeting's minutes and reports. It is told to state a decision only when the minutes record one, and every item links to the documents it was written from. Any sentence with a number or a name that can't be found in those papers is removed automatically. Summaries can still contain mistakes, so the official papers are always one click away.",
          "Summaries cover the main meetings, such as the full Council, the Cabinet or main decision-making committees, scrutiny and planning, and other committees' meetings from the last year. There is a monthly spending limit, so some meetings wait for a summary.",
        ],
      },
      {
        title: "Declarations of interest",
        body: [
          "When councillors declare an interest at a meeting, the minutes record it. We read those declarations from the minutes and link each one to the councillor when the name matches exactly one councillor.",
        ],
      },
      {
        title: "Which councils are covered",
        body: [
          "We list every principal council in England, Scotland, Wales and Northern Ireland. Councils whose records we read in full have pages for their councillors, committees, meetings and papers. The rest have a short page from the official register of councils until we connect them.",
          "Not every part of every council's record is complete yet. Meeting history goes back several years for some councils and only a few weeks for others. Some councils' websites block downloads of their reports, so their summaries rest on the minutes alone. A few publish agendas or minutes in a form we can't read yet: their pages list the meetings and link to the council's own. Where a council's councillors or meetings haven't loaded, its pages say so.",
        ],
      },
    ],
    statusTitle: "Data status",
    statusLede: "When each part of the daily update last ran. \"With gaps\" means that some councils' pages couldn't be read that day.",
    job: "Update",
    parts: {
      meetings: "Meetings, agendas and minutes",
      people: "Councillors, committees and Cabinet posts",
      planned: "Decisions councils plan to take",
      elections: "Election dates and results",
      watchdogs: "What the watchdogs say",
      tax: "Council tax",
      summaries: "AI summaries of meetings",
      overviews: "AI overviews of topics and councils",
      search: "Search",
    },
    lastRun: "Last run",
    result: "Result",
    results: { ok: "Completed", partial: "Completed with gaps", failed: "Failed", running: "Running" },
    neverRun: "The daily update hasn't run yet.",
    sourceTitle: "Where visitors came from",
    sourceBody: [
      "We set no cookies for reading. When you arrive from an advert or from a link on another site, we keep one small cookie for 90 days that says only where you came from: the advert's campaign tags, the name of the site that sent you, the first page you opened and the day. It holds nothing about you and no identifier. If you then sign up for the weekly email, start a monitor or buy briefing credits, we save that with the sign-up or payment, so we can tell which adverts and sites bring people who use OpenCouncils. It is never shared and never used to show you adverts.",
      "If you'd rather we didn't, you can opt out with one click. The cookie then says only that you opted out, and nothing is saved.",
    ],
    sourceOptOut: "Opt out of this cookie",
    contactTitle: "Contact",
    contactBody: "Spotted a mistake, or want your council covered sooner? Email [{email}](email).",
  },
  cy: {
    title: "Am OpenCouncils",
    lede: "Mae OpenCouncils yn gwneud cofnodion cyhoeddus cynghorau Cymru yn hawdd eu dilyn. Mae'n annibynnol, am ddim ac yn defnyddio data cyhoeddus.",
    sections: [
      {
        title: "O ble mae'r wybodaeth yn dod",
        body: [
          "Mae pob cyngor yng Nghymru yn cyhoeddi ei gyfarfodydd, agendâu, adroddiadau a chofnodion. Mae'r rhan fwyaf yn defnyddio system o'r enw ModernGov, sydd hefyd yn cynnig yr un wybodaeth fel data agored. Mae OpenCouncils yn darllen y data hwnnw bob dydd. Ar gyfer ambell gyngor ar system o'r enw CMIS, mae'n darllen y rhestrau o gyfarfodydd, pwyllgorau a chynghorwyr o'i thudalennau.",
          "Mae cynghorwyr, wardiau, pwyllgorau, dyddiadau cyfarfodydd, presenoldeb a phapurau pob cyfarfod yn dod yn syth gan y cyngor. Does dim byd yn cael ei amcangyfrif. Lle nad oes gennym ni ddim byd, rydyn ni'n dweud hynny.",
          "Mae dau beth yn cael eu darllen o dudalennau ar wefan y cyngor ei hun yn lle hynny: y swyddi sydd gan aelodau ei Gabinet, lle nad yw'r data agored yn eu rhoi, a'i restr o'r penderfyniadau y mae'n bwriadu eu gwneud. Mae OpenCouncils yn darllen y rhain yn agored, o dan ei enw ei hun.",
        ],
      },
      {
        title: "Sut mae'r crynodebau'n cael eu hysgrifennu",
        body: [
          "Dyw cynghorau ddim yn cyhoeddi cofnod gair am air o'r hyn sy'n cael ei ddweud mewn cyfarfodydd. Yn hytrach, maen nhw'n cyhoeddi cofnodion: cofnod swyddogol byr o'r hyn a benderfynodd pob cyfarfod. Unwaith y bydd y cofnodion wedi'u cyhoeddi, mae OpenCouncils yn defnyddio AI i esbonio pob penderfyniad a'r rhesymau a roddwyd drosto mewn Cymraeg a Saesneg clir. Cyn hynny, ar gyfer y prif gyfarfodydd, mae'n esbonio beth mae'r adroddiadau ar yr agenda yn ei gynnig, ac yn dweud yn glir nad oes dim wedi'i benderfynu eto.",
          "Mae llawer o gynghorau'n cyhoeddi'r penderfyniadau ar eu pen eu hunain yn gyntaf, ychydig ddyddiau ar ôl cyfarfod. Lle maen nhw'n gwneud hynny, mae tudalen y cyfarfod yn eu rhoi air am air nes daw'r cofnodion.",
          "Dim ond cofnodion ac adroddiadau'r cyfarfod hwnnw y mae'r AI yn eu cael. Mae'n cael ei gyfarwyddo i nodi penderfyniad dim ond pan fydd y cofnodion yn ei gofnodi, ac mae pob eitem yn cysylltu â'r dogfennau y cafodd ei hysgrifennu ohonyn nhw. Mae unrhyw frawddeg â rhif neu enw na ellir dod o hyd iddo yn y papurau hynny'n cael ei thynnu'n awtomatig. Gall crynodebau gynnwys camgymeriadau o hyd, felly mae'r papurau swyddogol bob amser un clic i ffwrdd.",
          "Mae crynodebau'n ymdrin â chyfarfodydd y Cyngor llawn, y Cabinet, pwyllgorau craffu a phwyllgorau cynllunio yn ôl i fis Mai 2022, lle mae gan OpenCouncils nhw, a chyfarfodydd pwyllgorau eraill o'r flwyddyn ddiwethaf. Mae terfyn gwario misol, felly gall ambell gyfarfod aros am grynodeb.",
        ],
      },
      {
        title: "Datganiadau o fuddiant",
        body: [
          "Pan fydd cynghorwyr yn datgan buddiant mewn cyfarfod, mae'r cofnodion yn ei gofnodi. Mae OpenCouncils yn darllen y datganiadau hynny o'r cofnodion ac yn cysylltu pob un â'r cynghorydd pan fydd yr enw'n cyfateb i un cynghorydd yn unig.",
        ],
      },
      {
        title: "Pa gynghorau sydd wedi'u cynnwys",
        body: [
          "Rydyn ni'n rhestru pob prif gyngor yng Nghymru, Lloegr, yr Alban a Gogledd Iwerddon. Mae gan y cynghorau rydyn ni'n darllen eu cofnodion yn llawn dudalennau i'w cynghorwyr, eu pwyllgorau, eu cyfarfodydd a'u papurau. Mae gan y gweddill dudalen fer o gofrestr swyddogol y cynghorau nes i ni eu cysylltu.",
          "Nid yw pob rhan o gofnod pob cyngor yn gyflawn eto. Mae hanes cyfarfodydd yn mynd yn ôl sawl blwyddyn ar gyfer rhai cynghorau a dim ond ychydig wythnosau ar gyfer eraill. Mae gwefannau rhai cynghorau'n rhwystro lawrlwytho eu hadroddiadau, felly mae eu crynodebau'n seiliedig ar y cofnodion yn unig. Mae ambell un yn cyhoeddi agendâu neu gofnodion mewn ffurf na allwn ni ei darllen eto: mae eu tudalennau'n rhestru'r cyfarfodydd ac yn cysylltu â rhai'r cyngor ei hun. Lle nad yw cynghorwyr neu gyfarfodydd cyngor wedi'u llwytho, mae ei dudalennau'n dweud hynny.",
        ],
      },
    ],
    statusTitle: "Statws y data",
    statusLede: "Pryd y rhedodd pob rhan o'r diweddariad dyddiol ddiwethaf. Mae \"gyda bylchau\" yn golygu nad oedd modd darllen tudalennau rhai cynghorau y diwrnod hwnnw.",
    job: "Diweddariad",
    parts: {
      meetings: "Cyfarfodydd, agendâu a chofnodion",
      people: "Cynghorwyr, pwyllgorau a swyddi'r Cabinet",
      planned: "Penderfyniadau y mae cynghorau'n bwriadu eu gwneud",
      elections: "Dyddiadau a chanlyniadau etholiadau",
      watchdogs: "Beth mae'r cyrff gwarchod yn ei ddweud",
      tax: "Y dreth gyngor",
      summaries: "Crynodebau AI o gyfarfodydd",
      overviews: "Trosolygon AI o bynciau a chynghorau",
      search: "Chwilio",
    },
    lastRun: "Rhedodd ddiwethaf",
    result: "Canlyniad",
    results: { ok: "Wedi'i gwblhau", partial: "Wedi'i gwblhau gyda bylchau", failed: "Wedi methu", running: "Yn rhedeg" },
    neverRun: "Dyw'r diweddariad dyddiol ddim wedi rhedeg eto.",
    sourceTitle: "O ble daeth ymwelwyr",
    sourceBody: [
      "Nid yw OpenCouncils yn gosod cwcis er mwyn darllen. Pan fyddwch chi'n cyrraedd o hysbyseb neu o ddolen ar wefan arall, rydyn ni'n cadw un cwci bach am 90 diwrnod sy'n dweud dim ond o ble daethoch chi: tagiau ymgyrch yr hysbyseb, enw'r wefan a'ch anfonodd, y dudalen gyntaf a agoroch chi a'r diwrnod. Does dim byd amdanoch chi ynddo, a dim dynodwr. Os byddwch chi wedyn yn cofrestru ar gyfer yr e-bost wythnosol, yn dechrau monitor neu'n prynu credydau briffio, rydyn ni'n cadw hynny gyda'r cofrestriad neu'r taliad, er mwyn gweld pa hysbysebion a gwefannau sy'n dod â phobl sy'n defnyddio OpenCouncils. Dydyn ni byth yn ei rannu nac yn ei ddefnyddio i ddangos hysbysebion i chi.",
      "Os byddai'n well gennych chi beidio, gallwch chi optio allan gydag un clic. Wedyn bydd y cwci'n dweud dim ond eich bod chi wedi optio allan, a does dim byd yn cael ei gadw.",
    ],
    sourceOptOut: "Optio allan o'r cwci hwn",
    contactTitle: "Cysylltu",
    contactBody: "Wedi gweld camgymeriad, neu eisiau i'ch cyngor gael ei gynnwys yn gynt? Anfonwch e-bost at [{email}](email).",
  },
});
