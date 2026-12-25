import type { Messages } from "../messages";

/** Written by number: as characters in the source they could not be told from a space or from nothing. */
const NO_BREAK_SPACE = String.fromCodePoint(0xa0);
const THIN_SPACE = String.fromCodePoint(0x2009);
const ZERO_WIDTH_SPACE = String.fromCodePoint(0x200b);
const WORD_JOINER = String.fromCodePoint(0x2060);

/** What a telemark is, said first in the step of the telemark for every way of steering. */
const TELEMARK = "テレマークは、片足を前に出して着地する姿勢です。";

const mouseSteps = (letters: boolean): readonly string[] => [
  `風がよくなったら、マウスの左ボタンをクリック${letters ? "（またはZキー）" : ""}すると、ジャンパーが滑り出します。スタートの制限時間は16秒です。`,
  `踏み切りの直前に、マウスの左右のボタンを同時に押し${letters ? "（またはZキーとXキー）" : ""}、踏み切ったら離します。片方のボタンだけでは踏み切りが弱くなります。`,
  "マウスを手前や奥に動かすと、ジャンパーの前傾が変わります。上下の矢印キーでも同じです。",
  `${TELEMARK}着地の直前に左か右のボタンを押します。着地の約0.4秒前が目安です。1つ目のすぐあとに2つ目を押すと幅のせまいテレマークになり、間があくほど幅が広くなります。`,
  "両方のボタンを同時に押すと、両足をそろえて着地します。大ジャンプではこのほうが安定しますが、飛型点は低くなります。",
  `飛型点が出たら、左ボタンをクリック${letters ? "（またはRキー）" : ""}すると次のジャンプに進みます。ジャンパーがアウトランで止まると、${letters ? "Pキーでジャンプのリプレイを見て、Sキーで保存できます" : "メニューからジャンプを見たり保存したりできます"}。リプレイ中は、スペースキーか画面のクリックで一時停止と再開ができます。`,
  "Escキーで、設定とこの説明があるメニューが開きます。その間ゲームは止まります。全画面表示はメニューか、ブラウザのF11キーで切り替えられます。",
];

const CONFIRM_REMOVE = "削除しますか？";

export const messages: Messages = {
  appName: "Telemark",
  version: (version) => `バージョン${version}`,
  back: "戻る",
  fileNotRead: "選んだファイルを読み込めませんでした。もう一度選び直せます。",
  hillLabel: (name, kPointM) => `${name} K${kPointM}`,
  fallbackHill: (number) => `ジャンプ台${number}`,
  townHills: ["ザコパネ1", "ザコパネ2", "カルパチ", "ヴィスワ", "シュチルク"],
  ownHills: {
    "own-3": "練習用",
    "own-14": "うさぎ山",
    "own-15": "森の広場",
    "own-16": "ヒースの丘",
    "own-17": "樹氷",
    "own-18": "ひなた山",
    "own-19": "夕映え",
    "own-20": "氷壁",
    "own-21": "フェーン",
    "own-22": "はやぶさ",
    "own-23": "おおわし",
    "own-24": "もみの木",
    "own-25": "尾根",
    "own-26": "岩峰",
    "own-27": "かもしか",
    "own-28": "峠",
    "own-29": "とうひの森",
    "own-30": "いただき",
    "own-31": "なだれ",
    "own-32": "暴風",
    "own-33": "氷河",
    "own-34": "雷鳴",
    "own-35": "巨人",
  },

  format: { decimalSeparator: ".", dateLocale: "ja-JP" },
  // Japanese puts no space after its full stop; the zero width space stands for that.
  punctuation: { list: "、", notes: "、", sentenceEnd: "。", sentenceGap: ZERO_WIDTH_SPACE, parts: "・" },
  fileNames: { replay: "replay", replays: "replays", contest: "contest" },
  page: {
    loading: "Telemark：ゲームを読み込んでいます。この表示が消えないときは、",
    reload: "ページを再読み込みしてください",
    oldBrowser:
      "このブラウザは古いため、Telemarkで遊べません。ゲームはChromeとEdgeのバージョン109以降、Firefoxの113以降、Safariの16.4以降で動きます。ブラウザを更新するか、別のブラウザで開いてください。",
    noScript: "TelemarkにはJavaScriptが必要ですが、このブラウザではオフになっています。",
  },

  pageTitle: {
    hills: "ジャンプ台の選択",
    outfit: "ウェア",
    howTo: "飛び方",
    install: "アプリとして使う",
    about: "このゲームについて",
    settings: "設定",
    replays: "リプレイ",
    competitionSetup: "大会",
    competition: (hillLabel) => `大会：${hillLabel}`,
    cupStandings: "ワールドカップ：総合順位",
    cupEnd: "ワールドカップ：最終結果",
    teamCupStandings: "団体カップ：総合順位",
    teamCupEnd: "団体カップ：最終結果",
    jump: (hillLabel) => `ジャンプ：${hillLabel}`,
    withApp: (screen, app) => `${screen}・${app}`,
  },

  disqualificationReasons: {
    timeout: "スタート時間切れ",
    earlyTakeoff: "踏み切りが早すぎる",
  },

  menu: {
    tagline: "DOS時代のスキージャンプ",
    homage: { before: "もとになったゲーム：", original: "Deluxe Ski Jump 2", after: "（Mediamond、Jussi Koskela）" },
    navigation: "メインメニュー",
    training: "練習",
    competition: "大会",
    replays: "リプレイ",
    outfit: "ウェア",
    settings: "設定",
    howTo: "飛び方",
    install: "アプリとして使う",
    about: "このゲームについて",
    loadFiles: "DSJ2ファイルの読み込み",
    resumeCompetition: "大会の再開",
    resumeCompetitionOf: { individual: "個人戦の再開", team: "団体戦の再開" },
    quit: "ゲーム終了",
    quitRefused: (mac) =>
      `ゲームからはこのタブを閉じられません。×ボタンか${mac ? "Cmd+W" : "Ctrl+W"}キーで閉じられます。全画面表示は${mac ? "Ctrl+Cmd+Fキー" : "F11キー"}で終了できます。`,
    filesHelp:
      "DSJ2のジャンプ台は、お手持ちのゲームのDsj.exeに入っています。このファイルを選ぶだけで使えます。Dsj.datは必須ではありませんが、読み込むとDSJ2の音が使えます。ファイルはブラウザの中に残り、どこにも送信されません。",
    originalCount: (count) => `DSJ2のジャンプ台：${count}。`,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `ファイル（${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join("、")}）はこのブラウザに保存されています。`,
    filesNotRemembered: "このブラウザはファイルを保存できません。ページを閉じると、もう一度選ぶ必要があります。",
    filesForgotten: "保存していたDSJ2ファイルをゲームから削除しました。",
    filesNotForgotten:
      "ブラウザは保存されたDSJ2ファイルを削除できませんでした。ゲームを再読み込みすると、もう一度試せます。",
    forgetFiles: "保存したDSJ2ファイルを削除",
    notPersistent: "このブラウザはデータを保存できません。ページを閉じると記録は消えます。",
    replaysNotStored: "リプレイを保存できませんでした。新しいリプレイは、ページを閉じると消えることがあります。",
    sourceCode: "GitHubのソースコード（新しいタブ）",
  },

  competition: {
    setupTitle: "大会",
    kind: "大会の種類",
    kinds: { individual: "個人戦", team: "団体戦" },
    teams: "チーム",
    teamName: (number) => `チーム${number}`,
    lastTeam: "大会には1チーム以上の出場が必要です。",
    teamControl: "チーム全員",
    teamControls: { player: "プレイヤー", cpu: "コンピュータ", mixed: "混在" },
    memberControls: { player: "プレイヤー", cpu: "コンピュータ" },
    controlLabel: (who) => `操作：${who}`,
    setMembers: "選手の設定",
    setMembersOf: (team) => `選手の設定：${team}`,
    teamNameLabel: (team) => `チーム名：${team}`,
    memberNameLabel: (who) => `選手名：${who}`,
    editTeam: "チームの編集",
    editColours: "チームカラーの編集",
    editColoursOf: (team) => `チームカラーの編集：${team}`,
    defaultColours: "標準カラー",
    defaultColoursOf: (team) => `標準カラー：${team}`,
    teamColours: (team) => `チームカラー：${team}`,
    teamSwatch: (team, part, colour) => `${team}、${part}：${colour}`,
    teamPreview: (team) => `選んだウェアのジャンパーのプレビュー：${team}`,
    teamWatchCpu: "ライバルのジャンプを見る",
    teamSummary: (count) => (count === 1 ? "団体戦1戦" : `団体カップ：${count}戦`),
    secondRound: "2回目の飛ぶ順番",
    secondRounds: {
      fis: "下位チームから順に（FIS）",
      original: "1回目と同じ順（DSJ2）",
    },
    hills: "ジャンプ台",
    ownHills: "このゲームの台",
    originalHills: "DSJ2の台",
    selectAllHills: "すべて選択",
    clearHills: "選択解除",
    noHill: "大会にはジャンプ台が1つ以上必要です。",
    doubleCup: "ダブルカップ",
    doubleCupNote: (on) =>
      on
        ? "選んだジャンプ台で2戦ずつ行います。まず全部の台で順に1戦、そのあと同じ順でもう1戦です。"
        : "選んだジャンプ台で1戦ずつ行います。ダブルカップをオンにすると、同じ順で2戦ずつになります。",
    summary: (count) => (count === 1 ? "1戦" : `ワールドカップ：${count}戦`),
    competitionOf: (n, of) => `第${n}戦（全${of}戦）`,
    toCupStandings: "次へ：総合順位",
    toCupEnd: "最終結果へ",
    cupTitle: "ワールドカップ",
    teamCupTitle: "団体カップ",
    cupAfter: (n, of) => `全${of}戦中${n}戦終了時点の総合順位`,
    cupEndSubtitle: (count) => `最終結果・全${count}戦`,
    cupNext: (hillLabel, n, of) => `次：${hillLabel}（第${n}戦／全${of}戦）`,
    cupPoints: "ポイント",
    cupLastPoints: "前戦",
    cupGained: (points) => `+${points}`,
    leader: "首位",
    repeat: "同じ大会をもう一度",
    podium: "表彰台",
    podiumEntry: (place, name, points, wins) => `${place}位：${name}、${points}点、${wins}勝`,
    podiumWins: (wins) => `${wins}勝`,
    cupPointsText: (points) => `${points}点`,
    players: "プレイヤー",
    playerName: (number) => `プレイヤー${number}`,
    cpus: "ライバル",
    levels: ["最弱", "弱い", "ふつう", "強い", "スーパー", "ランダム"],
    levelLabel: (name) => `レベル：${name}`,
    takesPart: (name) => `${name}が出場`,
    watchCpu: "ライバルのジャンプを見る",
    disqualificationRule: "失格の扱い",
    disqualificationRules: {
      original: "減点（DSJ2）",
      fis: "その回は0点（FIS）",
    },
    rivalLanding: "ライバルの着地",
    rivalLandings: {
      original: "DSJ2と同じ",
      improved: "改良版",
    },
    start: "大会開始",
    nobody: "大会には1人以上の出場が必要です。",
    boardTitle: "試合",
    round: (round) => `${round}回目`,
    afterRound: (round) => `${round}回目終了時点の結果`,
    finalTitle: "最終順位",
    next: (name) => `次：${name}のジャンプ`,
    nextRound: (round) => `${round}回目を開始`,
    menu: "メニュー",
    abandon: "大会の中断",
    abandonQuestion: "大会を抜けますか？",
    abandonLeave: "メニューに戻る（大会は保存されます）",
    abandonEnd: "大会を終了（保存は削除されます）",
    abandonBack: "戻る",
    keptLine: (parts) => parts.join("・"),
    keptCompetition: (n, of) => `第${n}戦（全${of}戦）`,
    keptStandings: (n, of) => `全${of}戦中${n}戦終了時点の順位`,
    keptOver: "最終結果",
    keptFinal: "最終順位",
    keptTeams: "団体戦",
    keptUnreadable: "このバージョンのゲームでは読み込めません",
    originalHillsByNumber: (numbers) => `DSJ2の${numbers.join("、")}番のジャンプ台`,
    missingHills: (hills, originalOnly) =>
      `この大会のジャンプ台が足りません：${hills}。${
        originalOnly
          ? "DSJ2のジャンプ台は、メインメニューでDSJ2ファイルを読み込むと使えます。保存した大会はそのまま残ります。"
          : "一覧にあるこのゲームの台がこのバージョンにないため、この大会は最後まで行えません。"
      }`,
    replaceQuestion: (kept) =>
      `保存中の大会があります（${kept}）。新しい大会を始めますか？保存中の大会は上書きされます。`,
    replaceYes: "はい、新しく始める",
    replaceNo: "いいえ、戻る",
    saveToFile: "大会をファイルに保存",
    fileTitle: "Telemarkの大会",
    fileSaved: {
      shared: "大会ファイルを共有しました。",
      downloaded: "大会ファイルの準備ができました。ブラウザが保存するか、保存先をたずねます。",
      cancelled: "",
    },
    loadFromFile: "ファイルから大会を読み込む",
    fileRefused: {
      notContest: "これはTelemarkの大会ファイルではありません。",
      newer: "このファイルは、より新しいバージョンのゲームで保存されたものです。",
      damaged: "大会ファイルが壊れているか、一部が欠けています。",
    },
    startList: "スタートリスト",
    duringRound: (round) => `${round}回目の途中経過`,
    columns: {
      place: "順位",
      placeShort: "位",
      startNumber: "スタート番号",
      startNumberShort: "番",
      name: "選手",
      team: "チーム",
      jump: (round) => `${round}回目`,
      total: "合計",
      wins: "勝利数",
    },
    cupTieRule:
      "同点の場合は、勝利数の多い選手が上位です。次に2位の回数、その下の順位の回数で比べます。すべて同じなら抽選で決まります。",
    teamCupTieRule:
      "同点の場合は、勝利数の多いチームが上位です。次に2位の回数、その下の順位の回数で比べます。すべて同じなら抽選で決まります。",
    cupTieNarrow: "勝利数は、広い画面の表で見られます。たとえば、スマホを横向きにすると表示されます。",
    distance: (distance) => `${distance}m`,
    pointsUnit: "点",
    pointsUnitShort: "点",
    fell: "転倒",
    disqualifiedShort: "失格",
    disqualified: "失格",
    // A bare number under the header of places: with its counter it does not fit the column of a phone.
    place: (place) => `${place}`,
    startNumberSpoken: (n) => `スタート番号${n}`,
    noJump: "-",
    nextJumper: "次に飛ぶ",
    nextJumperShort: "次",
    hillRecord: (distance, holder) =>
      `この端末のバッケンレコード：${distance}m${holder === undefined ? "" : `・${holder}`}`,
    noHillRecord: "この端末のバッケンレコード：-",
    nextWithPlace: (name, place) => `次：${name}のジャンプ（現在${place}位）`,
    hudName: (name, round) => `${name.toUpperCase()}・${round}回目`,
    skip: "スキップ",
    skipKey: "（Enterキー）",
  },

  size: {
    kb: (amount) => `${amount}${NO_BREAK_SPACE}KB`,
    mb: (amount) => `${amount}${NO_BREAK_SPACE}MB`,
  },

  nowPlaying: {
    training: (hillLabel) => `練習：${hillLabel}`,
  },

  replays: {
    title: "リプレイ",
    intro:
      "ここには、バッケンレコード、保存したジャンプ、最近のジャンプ、読み込んだリプレイ（DSJ2の.rplファイルと、このゲームのリプレイファイル）があります。バッケンレコードは自動で保存されます。ほかのジャンプは、ジャンプやリプレイのメニューの「直前のジャンプを保存」で残せます。",
    load: "リプレイの読み込み（*.rpl、リプレイファイル *.json、圧縮ファイル *.zip）",
    needsGame:
      "DSJ2のリプレイにはDSJ2のジャンプ台が必要です。メインメニューでDSJ2ファイルを読み込むと使えるようになります。",
    notReplay: "これはDSJ2のリプレイファイル（.rpl）ではありません。",
    damaged: "リプレイファイルが壊れています。チェックサムが一致しません。",
    badValues: "リプレイに正しくないデータがあるため、再生できません。",
    noHill: (hillNumber) => `読み込んだDsj.exeには、このリプレイの${hillNumber}番のジャンプ台がありません。`,
    groups: { record: "バッケンレコード", kept: "保存済み", recent: "最近のジャンプ", loaded: "読み込み済み" },
    groupTitle: (name, count) => `${name}（${count}）`,
    empty: "保存されたリプレイはまだありません。",
    row: (distance, points, date, size) => `${distance}・${points}点・${date}・${size}`,
    when: (day, time) => `${day}${NO_BREAK_SPACE}${time}`,
    distance: (metres, fell) => (fell ? `${metres}m（転倒）` : `${metres}m`),
    watch: "再生",
    keep: "保存",
    remove: "削除",
    confirmRemove: CONFIRM_REMOVE,
    confirmRemoveRow: (replay) => `リプレイ「${replay}」を削除しますか？`,
    usage: (count, used, budget) => `リプレイ：${count}件。${budget}のうち${used}を使用中。`,
    removeOldest: "古い順に削除",
    removeOldestCount: "古いほうから削除する数（バッケンレコードは残ります）",
    removed: (count) => `リプレイを${count}件削除しました。`,
    keptFull: "保存できるリプレイ（100件）がいっぱいです。古いものを削除すると、新しく保存できます。",
    loadedFull: "読み込めるリプレイ（100件）がいっぱいです。古いものを削除すると、新しく読み込めます。",
    alreadyKept: "このジャンプは保存済みです。",
    keptDone: "保存しました。",
    cleanedAway: "保存しませんでした。設定の削除ルールで、すぐに削除されるためです。",
    olderRemoved: (count) => `設定の削除ルールで、古いリプレイを${count}件削除しました。`,
    notReady: "リプレイを読み込み中です。少し待つと、もう一度試せます。",
    removeArmed: `もう一度「${CONFIRM_REMOVE}」を選ぶと削除します。`,
    select: (replay) => `選択：${replay}`,
    rowAction: (action, replay) => `${action}：${replay}`,
    foldedSelected: (count) => `選択中：${count}件`,
    selectAll: "すべて選択",
    selectNone: "すべて解除",
    exportSelected: (count) => `選択分の書き出し（${count}）`,
    removeSelected: (count) => `選択分の削除（${count}）`,
    confirmRemoveSelected: (count) => `リプレイ${count}件を削除しますか？`,
    exportTitle: "Telemarkのリプレイ",
    exported: {
      shared: "リプレイのファイルを共有しました。",
      downloaded: "リプレイのファイルの準備ができました。ブラウザが保存するか、保存先をたずねます。",
      cancelled: "",
    },
    imported: (added, already) =>
      already === 0
        ? `リプレイを${added}件読み込みました。`
        : `リプレイを${added}件読み込みました。保存済みは${already}件です。`,
    importUnreadable: (count) => `読み込めなかったリプレイ：${count}件。`,
    importSkipped: (count) => `リプレイではないため飛ばしたファイル：${count}件。`,
    importUnplaceable: (count, reasons) => `追加できなかったDSJ2のリプレイ：${count}件。${reasons.join("")}`,
    importCleanedAway: (count) => `設定の削除ルールですぐに削除されるため、飛ばしたリプレイ：${count}件。`,
    importUntrue: (count) => `ファイルに記録された結果と合わないため、飛ばしたリプレイ：${count}件。`,
    notReplayFile: "これはDSJ2のリプレイファイル（.rpl）でも、このゲームのリプレイファイルでもありません。",
    onlyForVisit: "このブラウザはリプレイを残せません。ページを閉じると消えます。",
    budgetFull: "リプレイの保存容量がいっぱいです。古いものを削除すると、新しく保存できます。",
    notTrue: "このリプレイは、このバージョンのゲームに合わないか壊れているため、再生できません。",
    hillMissing:
      "このリプレイのジャンプ台はゲームにありません。DSJ2のジャンプ台は、メインメニューでDSJ2ファイルを読み込むと使えます。",
    hillRetired:
      "これは、このジャンプ台の以前の形で飛んだジャンプです。その形はもうゲームにないため、再生できません。削除はできます。",
    retiredHill: (hillLabel) => `${hillLabel}（以前の形）`,
    rplExport: ".rplに書き出し",
    rplExportLabel: (replay) => `DSJ2ファイル（.rpl）に書き出し：${replay}`,
    rplTitle: "DSJ2用のリプレイ",
    rplApproximate:
      "DSJ2でもこのジャンプの結果は同じですが、ジャンパーの動き（転倒後など）は少し違って見えることがあります。",
    rplExportSelected: (count) => `選択分を.rplに書き出し（${count}）`,
    rplCheckingMany: (done, all) => `DSJ2ファイル用にジャンプを確認中：${done}／${all}…`,
    rplExportedMany: (files, outcome, counts) =>
      [
        `${outcome === "shared" ? ".rplファイルを共有しました" : ".rplファイルの準備ができました"}：${files}件${files > 1 ? "（.zipにまとめてあります）" : ""}。${outcome === "shared" ? "" : "ブラウザが保存するか、保存先をたずねます。"}`,
        counts.approximate > 0 ? `結果は同じで、ジャンパーの動きが少し違うもの：${counts.approximate}件。` : "",
        counts.unfit > 0 ? `書き出せなかったもの：${counts.unfit}件。` : "",
        counts.ownHills > 0 ? `このゲームの台のため飛ばしたもの：${counts.ownHills}件。` : "",
        "DSJ2のゲームフォルダに入れると開けます。",
      ]
        .filter((part) => part !== "")
        .join(""),
    rplNoneFit: (unfit, ownHills) =>
      [
        "選んだジャンプは、どれも.rplに書き出せません。",
        unfit > 0 ? `DSJ2のファイルに収まらないもの：${unfit}件。` : "",
        ownHills > 0 ? `DSJ2にないこのゲームの台のもの：${ownHills}件。` : "",
      ]
        .filter((part) => part !== "")
        .join(""),
    keepForGood: "ずっと保存",
    rplExported: {
      shared: ".rplファイルを共有しました。DSJ2のゲームフォルダに入れると開けます。",
      downloaded:
        ".rplファイルの準備ができました。ブラウザが保存するか、保存先をたずねます。DSJ2のゲームフォルダに入れると開けます。",
      cancelled: "",
    },
    rplUnfit:
      "このジャンプは.rplに書き出せません。ジャンプに反映された操作（右ボタンだけの踏み切りや、踏み切りで2回に分けて押した操作など）が、DSJ2のファイルには収まりきりません。",
    rplUnfitMotion:
      "このジャンプは.rplに書き出せません。DSJ2のファイルに記録できる前傾の操作（マウス、指、傾き）は約15秒までです。このジャンプでは、転倒後などで、それより長く続きました。",
    rplUnfitDiffers: "このジャンプは.rplに書き出せません。DSJ2のファイルでは、別のジャンプになってしまいます。",
  },

  gameFiles: {
    datOnly: "Dsj.datを読み込みました。ジャンプ台はDsj.exeに入っています。そのファイルも選ぶと使えます。",
    noExe: "選んだファイルの中にDsj.exeがありません。",
    loaded: (count) => `読み込んだジャンプ台：${count}。`,
    loadedWithNames: (count) => `読み込んだジャンプ台：${count}。`,
    loadedWithoutDat: (count) => `読み込んだジャンプ台：${count}。選んだDsj.datは使われませんでした。`,
    unreadable:
      "ファイルを読み込めませんでした。DSJ2のバージョン2.10Pのファイルではないか、壊れている可能性があります。",
  },

  hills: {
    title: "練習するジャンプ台を選択",
    own: "このゲームの台",
    original: "DSJ2のジャンプ台",
    kPoint: (kPointM) => `K${kPointM}`,
    recordWord: "記録",
    recordShort: "記録",
    watchRecord: "リプレイ",
    watchRecordLabel: (hillLabel) => `記録のリプレイ：${hillLabel}`,
  },

  flags: {
    unknownCountry: "国不明",
    // oxfmt-ignore
    countryName: {
      AT: "オーストリア", AU: "オーストラリア", BE: "ベルギー", BY: "ベラルーシ", CA: "カナダ", CH: "スイス", CN: "中国", CZ: "チェコ", DE: "ドイツ",
      DK: "デンマーク", EE: "エストニア", ENG: "イングランド", FI: "フィンランド", FR: "フランス", GB: "イギリス", HU: "ハンガリー", IE: "アイルランド",
      IS: "アイスランド", IT: "イタリア", JP: "日本", KR: "韓国", KZ: "カザフスタン", LT: "リトアニア", LV: "ラトビア", NL: "オランダ", NO: "ノルウェー",
      PL: "ポーランド", RU: "ロシア", SE: "スウェーデン", SI: "スロベニア", SK: "スロバキア", UA: "ウクライナ", US: "アメリカ",
    },
  },

  settings: {
    title: "設定",
    language: "言語",
    languageAuto: "ブラウザに合わせる",
    languageFailed: "この言語を読み込めませんでした。接続してページを再読み込みすると、もう一度試せます。",
    signFont: "文字のフォント",
    signFontName: { pixel: "ドット文字", system: "端末のフォント" },
    leanTilt: "前傾の操作：傾き",
    leanFinger: "前傾の操作：指",
    sensitivityGroup: "操作の感度",
    sensitivityDown: "感度を下げる",
    sensitivityUp: "感度を上げる",
    replays: {
      group: "リプレイの設定",
      recent: (count) => (count === 0 ? "最近のジャンプの記録：オフ" : `最近のジャンプの記録：${count}件`),
      maxAge: "この日数より古いリプレイを削除（日）",
      maxSize: "合計がこれを超えたら古い順に削除（MB）",
      recordsStay:
        "どちらのルールも、保存したリプレイ、読み込んだリプレイ、最近のジャンプを削除します。日数はジャンプした日から数えます。バッケンレコードは削除しません。",
      sliderOn: "リプレイのスライダー：オン",
      sliderOff: "リプレイのスライダー：オフ",
      sliderNote: "リプレイ画面の下のスライダーで、好きな場面に移動できます。",
      ghostOn: "バッケンレコードのゴースト：オン",
      ghostOff: "バッケンレコードのゴースト：オフ",
      ghostNote: "練習中、この端末のバッケンレコードを再現する半透明のゴーストが、ジャンパーの横で一緒に飛びます。",
    },
    sensitivity: "感度：",
    scenery: "時間帯",
    sceneryName: { varied: "変化する", day: "昼", dusk: "夕暮れ", night: "夜" },
    weather: "天気",
    weatherName: { varied: "変化する", clear: "雪なし", snow: "雪", fog: "霧", snowFog: "雪と霧" },
    soundOn: "サウンド：オン",
    soundOff: "サウンド：オフ",
    soundSet: "サウンドの種類",
    soundSetName: { own: "新サウンド", original: "DSJ2の音" },
    originalNeedsDat: (loadButton) =>
      `DSJ2の音はDsj.datに入っています。メインメニューの「${loadButton}」で読み込めます。それまでは新サウンドが鳴ります。`,
    originalDatIncomplete: "読み込んだDsj.datには、DSJ2の音がそろっていません。代わりに新サウンドが鳴ります。",
    ownVolumeGroup: "新サウンドの音量",
    originalVolumeGroup: "DSJ2の音の音量",
    volumeDown: "音量を下げる",
    volumeUp: "音量を上げる",
    volume: (volume) => `音量：${volume}%`,
    volumeTest: "音量の確認",
    originalImprovedOn: "DSJ2の音の改良：オン",
    originalImprovedOff: "DSJ2の音の改良：オフ",
    originalImprovedNote:
      "ゲートの緑ランプの点滅音が聞こえます。転倒の音は大きくなり、雪面にぶつかった瞬間から鳴ります。助走と飛行の風の音は、より澄んだ音になります。オフにすると、DSJ2と同じ音になります。",
    hintsOn: "ジャンプ台のヒント：オン",
    hintsOff: "ジャンプ台のヒント：オフ",
    shortcuts: (keys, on) => `ジャンプ中のキー（${keys.join("、")}）：${on ? "オン" : "オフ"}`,
    fullscreenOn: "全画面表示：オン",
    fullscreenOff: "全画面表示：オフ",
    vibrationOn: "振動：オン",
    vibrationOff: "振動：オフ",
    distancePrecision: "飛距離の表示単位",
    distancePrecisionName: { cm: "0.01m", half: "0.5m（DSJ2と同じ）" },
    halfMetresNote:
      "例：100.37mのジャンプ。0.01mではジャンプ画面のバーと大会の表に100.37m、0.5mでは100.0mと表示されます。バッケンレコードとリプレイ一覧はいつもcm単位です。",
    pointsRule: "得点の計算",
    pointsRuleName: { centimetre: "1cm単位", dsj2: "0.5m単位（DSJ2と同じ）" },
    pointsRuleNote:
      "例：K90のジャンプ台で100.37mのジャンプ。飛距離の得点は、1cm単位では80.74点、DSJ2と同じ0.5m単位では80.0点です。進行中の大会は、始めたときの計算方法のままです。",
    countVisitsOn: "訪問の計測：オン",
    countVisitsOff: "訪問の計測：オフ",
    countVisitsNote:
      "変更は、次にゲームを読み込んだときから有効になります。詳しくは「このゲームについて」の「プライバシー」にあります。",
    tiltRefused: "モーションセンサーが許可されなかったため、前傾は指で操作します。",
    browserFullscreen: "この全画面表示はブラウザによるものです。F11キーで終了できます。",
  },

  outfit: {
    title: "ウェアの色の編集",
    part: { pants: "パンツ", sleeves: "そで", gloves: "手袋", helmet: "ヘルメット", skis: "スキー板" },
    swatch: ["黒", "グレー", "オリーブ", "オレンジ", "茶色", "赤", "深紅", "赤紫", "紫", "青", "青緑", "緑"],
    preview: "選んだウェアのジャンパーのプレビュー",
  },

  about: {
    title: "このゲームについて",
    sections: [
      {
        title: "Telemarkとは",
        text: "Telemarkはブラウザで遊ぶスキージャンプのゲームです。ジャンプの物理は、Deluxe Ski Jump 2（DOS版バージョン2.10P、2001年）を忠実に再現しています。オリジナルのゲームを解析して作り、1フレームずつ照らし合わせて確認しています。グラフィック、画面まわり、サウンドは、オリジナルの雰囲気で新しく作りました。",
      },
      {
        title: "感謝",
        text: "このゲームは、Deluxe Ski Jumpがなければ生まれませんでした。Jussi Koskelaは、マウスの少しの動きで飛ぶ感覚が味わえて、1メートルを競い合えるゲームを作りました。そのジャンプ台で、ポーランドをはじめ多くのプレイヤーが育ちました。ありがとうございます。",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: `ゲーム：Jussi Koskela（Mediamond）。写真：Kalevi Koskela。バージョン2.10Pのポーランド語翻訳：Piotr “V-${WORD_JOINER}car” Wikarek。`,
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński。コードはGPL-3.0-or-laterライセンス、フォントのSilkscreenとFusion PixelはSIL Open Font License 1.1です。",
      },
      {
        title: "独立したプロジェクト",
        text: "Telemarkは独立したプロジェクトで、Deluxe Ski Jumpの作者や発売元とは関係ありません。DSJ2のファイルはTelemarkに含まれていません。DSJ2のジャンプ台は、プレイヤー自身のコピーから読み込みます。",
      },
      {
        title: "プライバシー",
        text: "ウェブで公開しているゲームは、Cloudflare Web Analyticsで訪問数を数えています。ページを読み込むたびに、Cloudflareのスクリプトがブラウザ内で、ページのアドレス、どのページから来たか、読み込み時間、ブラウザとシステムの名前とバージョンを読み取り、Cloudflareに送ります。国は、CloudflareがIPアドレスから判定します。スクリプトは端末に何も保存しません。また、Cloudflareは、サイトをまたいで訪問者を追跡しないと表明しています。計測は設定の「訪問の計測」でオフにできます。変更は、次にゲームを読み込んだときから有効です。オフにしても、スクリプトをブロックしても、ゲームは何も変わりません。設定、記録、リプレイ、DSJ2ファイルはブラウザの中に残り、どこにも送信されません。",
      },
    ],
  },

  install: {
    title: "アプリとして使う",
    intro: "Telemarkは、スマホのホーム画面に追加したり、パソコンにインストールしたりできます。",
    steps: [
      {
        title: "iPhoneとiPad",
        text: "Safariでゲームを開き、共有ボタン（上向き矢印のついた四角）をタップして「ホーム画面に追加」を選び、「追加」で確定してください。",
      },
      {
        title: "Android",
        text: "Chromeのメニュー（3つの点）を開き、「ホーム画面に追加」か「アプリをインストール」を選んでください。",
      },
      {
        title: "パソコン：Chrome",
        text: "アドレスバーのインストールアイコンをクリックするか、ブラウザのメニューを開いて「キャスト、保存、共有」を選び、「ページをアプリとしてインストール」を選んでください。",
      },
      {
        title: "パソコン：Edge",
        text: "「設定など」を開き、「その他のツール」、「アプリ」、「このサイトをアプリとしてインストール」の順に選んでください。",
      },
      {
        title: "パソコン：Brave",
        text: "アドレスバーのインストールアイコンをクリックしてください。",
      },
      {
        title: "パソコン：Firefox（Windows版バージョン143以降、Microsoft Store版は150以降）",
        text: "アドレスバーのウェブアプリのアイコンをクリックして、ゲームをタスクバーに追加してください。",
      },
      {
        title: "パソコン：Safari（Mac、macOS 14以降）",
        text: "メニューの「ファイル」から「Dockに追加」を選んでください。",
      },
      {
        title: "パソコン：その他のブラウザ",
        text: "パソコンのブラウザには、ページをインストールできないものもあります。たとえばOperaではできません。インストールしなくても、ふつうのタブで遊べます。",
      },
      {
        title: "インストール後",
        text: "専用のアイコンから起動し、アドレスバーなしで表示され、インターネットがなくても遊べます。最初の1回は、すべてをダウンロードするために接続が必要です。",
      },
    ],
    storageTitle: "端末の使用容量",
    storageUsed: (size) =>
      `ゲームは、記録、リプレイ、読み込んだファイルを含めて、現在約${size}を使っています（ブラウザの報告による）。`,
    storageUnknown: "このブラウザでは、ゲームの使用容量がわかりません。",
    storageChecking: "確認中…",
    removalTitle: "ゲームの削除",
    removal: [
      {
        title: "iPhoneとiPad",
        text: "ホーム画面のゲームのアイコンを長押しして、削除してください。",
      },
      {
        title: "Android",
        text: "ゲームのアイコンを長押しして、アンインストールしてください。",
      },
      {
        title: "パソコン：Chrome",
        text: "ゲームのウィンドウでメニューを開き、「Telemarkをアンインストール」を選んで、「削除」を押してください。",
      },
      {
        title: "パソコン：Edge",
        text: "edge://appsを開き、ゲームの「詳細」を選んで、「アンインストール」を選んでください。",
      },
      {
        title: "パソコン：Brave",
        text: "ゲームのウィンドウのメニューからアプリをアンインストールするか、brave://appsを開いてそこからアンインストールしてください。",
      },
      {
        title: "パソコン：Firefox",
        text: "最後に残ったゲームのウィンドウで、アドレスバーのウェブアプリのアイコンをクリックしてください。ゲームはふつうのFirefoxのタブに戻り、タスクバーから消えます。",
      },
      {
        title: "パソコン：Mac",
        text: "ホームフォルダの「アプリケーション」フォルダからTelemarkを削除してください（Finderの「移動」から「ホーム」）。",
      },
      {
        title: "記録とリプレイ",
        text: "アプリを削除しても、記録、リプレイ、読み込んだDSJ2ファイルは残ることがあります。ブラウザの設定でこのサイトのデータを削除すると消えます。",
      },
    ],
  },

  howTo: {
    title: "飛び方",
    steering: "操作方法",
    steeringName: { mouse: "マウスとキーボード", touch: "LとRのエリア", tilt: "スマホを傾ける" },
    stepTitles: ["スタート", "踏み切り", "飛行", "テレマーク", "両足着地", "次のジャンプ", "メニュー"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "風がよくなったら、Lエリアをタップすると、ジャンパーが滑り出します。スタートの制限時間は16秒です。",
        "踏み切りの直前に、LとRのエリアを同時にタッチして、踏み切ったら指を離します。片方だけでは踏み切りが弱くなります。",
        "Lエリアで指を上下に動かすと、ジャンパーの前傾が変わります。指は飛行中ずっと置いたままでも、いったん離して置き直してもかまいません。",
        `${TELEMARK}着地の直前にRエリアをタップします。着地の約0.4秒前が目安です。すぐにもう一度Rをタップすると幅のせまいテレマークになり、間があくほど幅が広くなります。`,
        "LとRのエリアを同時にタッチすると、両足をそろえて着地します。大ジャンプではこのほうが安定しますが、飛型点は低くなります。",
        "飛型点が出たら、Lエリアをタップすると次のジャンプに進みます。",
        "画面の隅の一時停止ボタンで、設定とこの説明があるメニューが開きます。その間ゲームは止まります。",
      ],
      tilt: [
        "風がよくなったら、画面をタップすると、ジャンパーが滑り出します。スタートの制限時間は16秒です。",
        "踏み切りの直前に、両手の親指2本で画面を同時にタッチして、踏み切ったら離します。親指1本では踏み切りが弱くなります。",
        "スマホを手前や奥に傾けると、傾けた分だけジャンパーの前傾が変わります。スマホを止めていれば、その前傾のままです。",
        `${TELEMARK}着地の直前に親指1本で画面をタッチします。着地の約0.4秒前が目安です。すぐに2本目の親指を置くと幅のせまいテレマークになり、間があくほど幅が広くなります。`,
        "親指2本を同時に置くと、両足をそろえて着地します。大ジャンプではこのほうが安定しますが、飛型点は低くなります。",
        "飛型点が出たら、画面をタップすると次のジャンプに進みます。",
        "画面の隅の一時停止ボタンで、設定とこの説明があるメニューが開きます。その間ゲームは止まります。",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    competitionTitle: "大会",
    competition: [
      {
        title: "試合",
        text: "2回飛びます。2回目は1回目の順位の下から順に飛ぶので、首位の選手が最後です。",
      },
      {
        title: "ワールドカップ",
        text: "選んだジャンプ台で何戦か行います。各戦の順位に応じてカップのポイントがもらえます。100、80、60、50、45、40と続き、16位で15ポイントです。第1戦の飛ぶ順番は抽選で、次からは総合順位の下位から順です。総合首位の選手は最後に黄色いビブで飛びます。",
      },
      {
        title: "団体カップ",
        text: "選んだジャンプ台で団体戦を何戦か行います。チームの順位に応じて、カップのポイントが200、160、120、100もらえます。最初の台のチームの順番は抽選で、次からは総合順位の下位から順です。首位のチームの選手は黄色いビブで飛びます。",
      },
      {
        title: "チーム",
        text: "団体戦では、4チームそれぞれにチーム名と4人の選手名をつけ、ウェアの色を選べます。ウェアの5つの部分をそれぞれ12色から選び、ジャンパーのプレビューで確認できます。名前は16文字までで、ゲームが表示できる文字だけが使えます。それ以外の文字は省かれ、空にすると初めの名前に戻ります。始めた大会は、開始時の名前と色を使い続けます。色を決めていないプレイヤーのチームは、プレイヤーのウェアで飛びます。",
      },
      {
        title: "カップの同点",
        text: "勝利数の多い選手またはチームが上位です。次に2位の回数、その下の順位の回数で比べます。すべて同じなら、FISのルールと同じく抽選です。カップの途中では同点は同じ順位になり、最終順位では一人ずつ順位がつきます。",
      },
      {
        title: "ライバルの着地",
        text: "大会の設定で選べます。「DSJ2と同じ」では、ライバルはオリジナルと同じく早めに着地の構えに入るため、転びやすくなります。「改良版」では、上手なプレイヤーのように遅めに着地するので、転倒が減り、少し遠くまで飛びます。",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "インターネットなしで遊べるように準備しています。",
      ready: "インターネットなしで遊べます。",
      unavailable: "インターネットなしで遊ぶ準備は、まだできていません。",
    },
    cause: {
      "registration-refused":
        "ブラウザがゲームの保存を許可しませんでした（プライベートウィンドウや、ブラウザの設定が原因かもしれません）。",
      "install-failed":
        "ゲームのファイルを保存できませんでした。接続がないか、ディスクの空きが足りないのかもしれません。",
      "no-answer": "ゲームが保存されたかどうか、ブラウザから時間内に返事がありませんでした。",
      incomplete:
        "ゲームのファイルの一部がブラウザにありません（ディスクの空き不足や、サイトのデータの消去が原因かもしれません）。",
    },
    retry: {
      button: "再試行",
      checking: "確認中…",
      ready: "成功しました。",
      unavailable: "まだ準備できていません。",
    },
    reinstall: {
      button: "ゲームの再インストール",
      explanation: "ページが再読み込みされます。セーブ、記録、リプレイ、DSJ2ファイルは残ります。",
      reinstalling: "再インストール中…",
      failed: "再インストールできませんでした。もう一度試せます。",
    },
    detail: (detail) => `詳細：${detail}`,
    updateWaiting: (version) =>
      `${version === null ? "ゲームの新しいバージョンがあります。" : `ゲームの新しいバージョンがあります：${version}。`}ゲームを完全に閉じて（すべてのウィンドウを閉じ、スマホではアプリの切り替え画面からも終了して）、もう一度起動するとインストールされます。`,
    updateFound: (version) =>
      version === null ? "ゲームの新しいバージョンがあります。" : `ゲームの新しいバージョンがあります：${version}。`,
    slowWay: "ゲームのウィンドウをすべて閉じて、もう一度起動する方法もあります。",
    updatedElsewhere:
      "別のウィンドウでゲームが更新されました。このウィンドウは、再読み込みすると新しいバージョンになります。",
    reload: "再読み込み",
    installNow: "今すぐインストール",
    installing: "インストール中…",
    installFailed: "インストールできませんでした。もう一度試せます。",
    check: {
      button: "更新の確認",
      checking: "確認中…",
      latest: "最新バージョンです。",
      close: "お知らせを閉じる",
      found: "ゲームの新しいバージョンがあります。ダウンロードしています。",
      downloadFailed: "新しいバージョンをダウンロードできませんでした。あとでもう一度試せます。",
      saving: "ゲームを保存している途中です。",
      unreachable: "接続がないため、今は確認できません。",
      unsaved: "ゲームはまだ保存されていません。先に「再試行」が必要です。",
      unavailable: "このブラウザでは確認できません。",
    },
  },

  jumpScreen: {
    pause: "一時停止と設定",
    menuName: "ジャンプメニュー",
    pauseKey: "ESC：メニュー",
    pauseKeyName: "ESC：メニュー、一時停止と設定",
    canvas: (hillLabel, controls, contest = false, letters = true) => {
      const next = contest ? "次へ" : "もう一度";
      const how = {
        mouse: `マウスの左ボタン${letters ? "かZ" : ""}：スタート。両方のボタン${letters ? "かZとX" : ""}：踏み切り。マウスか矢印キー：前傾。着地直前にボタン：テレマーク。すぐもう一方のボタン：せまいテレマーク。両方同時：両足着地。ジャンプ後は左ボタン${contest || !letters ? "" : "かR"}：${next}。${letters ? "P：リプレイ。S：ジャンプの保存。" : ""}リプレイ中はスペースかクリック：一時停止。Esc：設定と説明のメニュー。`,
        touch: `Lエリア：スタート、指をすべらせて前傾。LとR同時：踏み切り。着地直前にRエリア：テレマーク。R2回：せまいテレマーク。LとR同時：両足着地。ジャンプ後はLエリア：${next}。リプレイ中は画面タップ：一時停止。一時停止ボタン：設定と説明のメニュー。`,
        tilt: `画面タップ：スタート。親指2本同時：踏み切り。スマホを傾ける：前傾。着地直前に親指1本：テレマーク。すぐもう1本：せまいテレマーク。親指2本同時：両足着地。ジャンプ後は画面タップ：${next}。リプレイ中は画面タップ：一時停止。一時停止ボタン：設定と説明のメニュー。`,
      };
      return `${hillLabel}のジャンプ。${how[controls]}`;
    },
    resume: "ゲームに戻る",
    held: (touch) => `一時停止中。${touch ? "タップ" : "クリック"}すると続きます。`,
    resumeKey: "（Escキー）",
    again: "もう一度ジャンプ",
    againKey: "（R）",
    watchKey: "（P）",
    keepKey: "（S）",
    changeHill: "ジャンプ台の変更",
    exit: "メインメニューへ",
    replay: {
      watch: "直前のジャンプを見る",
      speed: (speed) => `速度：${speed}`,
      fromStart: "最初から見る",
      end: "ジャンプに戻る",
      resume: "リプレイに戻る",
      other: "リプレイ一覧に戻る",
      jumpHere: "このジャンプ台で飛ぶ",
      keepLast: "直前のジャンプを保存",
      notYet: "ジャンパーがアウトランで止まると、ジャンプを見たり保存したりできます。",
      position: "再生位置",
      positionValue: (now, total) => `${total}秒中${now}秒`,
      positionShort: (now, total) => `${now} / ${total}秒`,
      keptLast: "直前のジャンプは「リプレイ」画面に保存されています。",
      alreadyKept: "このジャンプは保存済みです。",
    },
    tiltQuestion: "スマホを傾けて前傾を操作しますか？ブラウザがモーションセンサーの許可を求めます。",
    tiltYes: "はい、傾けて操作",
    tiltNo: "いいえ、指で操作",
    tiltNoSensor: "スマホから傾きがわからないため、今回は指で操作します。",
    turnLandscape: "スマホを横向きにすると、ジャンプの画面が広くなります。",
    padKey: { left: "L", right: "R" },
    padName: (label, shown) => `${label}。${shown.join("、")}`,
    leftPadHints: ["なぞる：前傾"],
    rightPadHints: ["L+R：踏み切り", "R：テレマーク", "R2回：せまいテレマーク", "空中でL+R：両足着地"],
    leftPadTilt: "画面の左半分：最初に触れた親指が左ボタン、2本目が右ボタンです",
    leftPad: "左ボタン：スタートと踏み切り。空中では上下になぞると前傾が変わります",
    rightPadTilt: "画面の右半分：最初に触れた親指が左ボタン、2本目が右ボタンです",
    rightPad: "右ボタン：左と同時で踏み切り。空中ではテレマーク、左と同時なら両足着地",
  },

  announcement: {
    jumpStarted: "ジャンプ開始。",
    replayStarted: "ジャンプのリプレイです。画面のクリックかタップで一時停止、Escでメニュー。",
    replayOver: {
      own: "リプレイ終了。画面のクリックかタップで新しいジャンプ。",
      original: "リプレイ終了。画面のクリックかタップでメニュー。",
    },
    replayReady: {
      mouse: "Pキーでジャンプを再生し、Sキーで保存できます。",
      touch: "ジャンプはメニューから再生と保存ができます。",
      tilt: "ジャンプはメニューから再生と保存ができます。",
    },
    nextJump: {
      mouse: "左ボタンかRでもう一度。",
      mouseWithoutLetters: "左ボタンでもう一度。",
      touch: "Lエリアでもう一度。",
      tilt: "画面タップでもう一度。",
    },
    contestNext: {
      mouse: "左ボタンで次へ。",
      touch: "Lエリアで次へ。",
      tilt: "画面タップで次へ。",
    },
    contestOver: "画面のクリックかタップで次へ。",
    record: "この端末の新記録です。",
    disqualified: (reason) => `失格：${reason}`,
    distance: (distance) => `${distance}メートル`,
    landing: (distance) => `着地：${distance}`,
    fall: (distance) => `転倒：${distance}`,
    notes: (notes) => `飛型点：${notes}。`,
    points: (points) => `得点：${points}点。`,
  },

  hud: {
    playerName: "プレイヤー1",
    newRecord: "この端末の新記録！",
    recordNew: (distance) => `新記録：${distance} ｍ`,
    recordOld: (distance) => `旧記録：${distance} ｍ`,
    recordSave: {
      saving: "保存中...",
      saved: "保存しました",
      visit: "ページを閉じると消えます",
      failed: "保存できませんでした",
    },
    neededToLead: (points, distance) => `首位まで：${points}点 (= ${distance} ｍ)`,
    contestTotal: (points, place) => `${points} (${place})`,
    disqualified: (reason) => `失格 ${reason}`,
    distance: (distance) => `${distance}${THIN_SPACE}ｍ`,
    speed: (speed) => `${speed}${THIN_SPACE}ｋｍ／ｈ`,
    points: (points) => `${points}点`,
    replay: (speed) => `リプレイ ${speed}`,
    replayPaused: (speed) => `リプレイ ${speed}：一時停止`,
    phase: {
      crash: "転倒",
      gate: "ゲート",
      inrun: "助走",
      takeoff: "踏み切り",
      flight: "飛行",
      landing: "着地",
      outrun: "アウトラン",
    },
    prompts: {
      mouse: {
        replay: "クリック：一時停止　ESC：メニュー",
        replayMenu: "クリック：メニュー",
        nextJump: "クリック：もう一度　ESC：メニュー",
        onward: "クリック：次へ　ESC：メニュー",
        replayReady: "P：リプレイ・S：保存",
        start: "左ボタン：スタート",
        takeoff: "両方のボタンで踏み切り",
        lean: "マウス：前傾",
        telemark: "着地の直前にボタン：テレマーク",
        width: "すぐもう一方のボタン：せまいテレマーク",
        twoFeet: "両方同時：両足で着地",
      },
      touch: {
        replay: "画面タップ：一時停止",
        replayMenu: "画面タップ：メニュー",
        nextJump: "L：もう一度",
        onward: "L：次へ",
        replayReady: "メニューでリプレイと保存ができます",
        start: "L：スタート",
        takeoff: "L+Rで踏み切り",
        lean: "Lエリアをなぞる：前傾",
        telemark: "着地の直前にR：テレマーク",
        width: "R2回：せまいテレマーク",
        twoFeet: "L+R：両足で着地",
      },
      tilt: {
        replay: "画面タップ：一時停止",
        replayMenu: "画面タップ：メニュー",
        nextJump: "画面タップ：もう一度",
        onward: "画面タップ：次へ",
        replayReady: "メニューでリプレイと保存ができます",
        start: "画面タップ：スタート",
        takeoff: "親指2本で踏み切り",
        lean: "スマホの角度：前傾",
        telemark: "着地の直前に親指1本：テレマーク",
        width: "すぐもう1本：せまいテレマーク",
        twoFeet: "親指2本同時：両足で着地",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS, versionLabel) => `${framesPerS}コマ/秒・${versionLabel}`,
    interval: (spread) => `フレーム ${spread}ms`,
    cost: (sim, draw) => `計算 ${sim}・描画 ${draw}ms`,
    losses: (dropped, long) => `失ったステップ ${dropped}・長いフレーム ${long}`,
  },
};
