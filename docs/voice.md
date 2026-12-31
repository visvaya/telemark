# The game's voice

How Telemark talks to players. Every text a player reads or hears lives in `src/text/`, in Polish; this
guide is for anyone who writes or reviews one. Examples are written exactly as the game shows them. General rules
for interface text and Polish typography that hold in any project are not repeated here; this file records only
what is particular to Telemark. `src/text/ui-text.test.ts` checks the rules that a machine can check ("the voice of
the texts").

## 1. Who reads, and how the game addresses them

- **The reader**: anyone who wants to jump, of any age and skill, often someone who played Deluxe Ski Jump 2 years
  ago, sometimes someone who never heard of it. No account, no sign-in, no technical knowledge assumed. They read
  in short moments: in the menu before a jump, in the jump menu mid-session, under a button after it did something
  unexpected.
- **Form of address**: the informal second person singular, with the pronoun in small letters in sentences: "ty",
  "twój", "ci". A label that stands alone starts with a capital, as every label does: "Twoja nazwa" on the rooms.
  Never a capital "Twój" or "Twoja" inside a sentence: interface text is not a letter.
  - Good: "Dsj.dat nie jest konieczny, ale daje nazwy skoczni z twojej wersji gry."
- **Gender-neutral**: no verb in the past tense of the player ("zrobiłeś", "zrobiłaś") and no "zrobiłeś/aś" splits.
  Use the present or the future ("obejrzysz", "zamkniesz"), an impersonal form ("Wczytano", "Zachowano") or a noun
  ("Usunięcie potwierdzisz…").
- **Who "we" is**: nobody. The game speaks impersonally or as itself in the first person singular for its own work
  in progress ("Sprawdzam…", "Instaluję grę od nowa…", "Pobieram ją."). The one exception is the thanks to the
  author of the original in "O grze" ("Dziękujemy."), where the people behind Telemark speak.

## 2. Tone

- **Serving**: the text offers and explains what the player can do; it never orders. Not "Zamknij grę", but
  "Zainstaluje się, gdy zamkniesz grę".
- **For everyone**: plain words that a player who never saw DSJ2 understands; a term of ski jumping is explained the
  first time a screen needs it ("Telemark to lądowanie z jedną nogą wysuniętą przed drugą."). Excludes jargon of
  browsers and files where a description of what the player sees does the job.
- **Unambiguous**: one meaning per sentence, every key, button and menu named exactly as the game shows it. Excludes
  "Na pewno usunąć 3?", where "3" could be anything.
- **Kind when something fails**: what happened, then what the player can do; the player is never blamed. Excludes
  bare "Błąd" and raw messages of the browser.
- **Short and human**: one idea per sentence, the everyday word over the formal one ("nie jest konieczny" over "jest
  opcjonalny"). Excludes superlatives, emoji and exclamation marks (the picture of the jump keeps the original's
  "NOWY REKORD NA TYM URZĄDZENIU!").
- **True**: no promise the game cannot keep. A downloaded file is "gotowy", never "zapisany", because the page cannot
  know whether the player cancelled the browser's save dialog.

## 3. Labels and sentences

- A **label** (a button, a menu item, a switch, a heading of a choice) names its own action and keeps its verb in the
  imperative: "Wczytaj pliki DSJ2", "Usuń zaznaczone (2)", "Zachowaj ostatni skok", "Wybierz skocznię do treningu".
  It has no full stop. This is not an order; it is the name of what the control does.
- A **sentence** (a note, a help step, an error, a message read out by a screen reader) invites or explains. Three
  shapes cover nearly every case:
  - what the player does and what follows: "Gdy wiatr ci odpowiada, klikasz lewym przyciskiem myszy i skoczek rusza.";
  - a condition and its result: "Zainstaluje się, gdy zamkniesz grę całkowicie i uruchomisz ją ponownie.";
  - an option: "Możesz też zamknąć wszystkie okna gry i uruchomić ją ponownie."
- **Steps of a jump** ("Jak skakać") describe what the player does, in the second person of the present tense: "Tuż
  przed progiem naciskasz oba przyciski myszy naraz (albo Z i X) i puszczasz je po wybiciu." The player reads them
  all, in order, as a description of a jump. **Steps for a platform** ("Gra jako aplikacja": one browser or device
  per step) are the one place where the imperative is allowed: the player reads only the step for their device and
  does what it says ("Otwórz grę w Safari, dotknij przycisku Udostępnij…"). They do not open with "Wystarczy", which
  fourteen steps in a row would turn into a template. A step names a menu item by its label when it is known and
  does not guess one when it is not.
- A note under a switch whose name is a term ("Duch rekordu", "Suwak powtórki") says in one sentence what the switch
  does; the switch names the note as its description (`aria-describedby`).
- A button named inside a sentence is quoted with its exact label: "najpierw „Spróbuj ponownie”".
- **Legends in the picture of the jump** ("KLIKNIJ: PAUZA", "L+P NA PROGU: WYBICIE") are labels of the controls in the
  style of the original game: capitals, control then effect, no full stop.

## 4. Writing rules

- Name keys and controls as the player sees them: "lewy przycisk myszy", "klawisz Z", "pole L", "Esc", "Spacja",
  "F11". The text matches the current setting (with the single-letter keys switched off, no text names Z, X, R, P or S).
- Facts from the original game stay as the original has them: hill names, jumper names, the levels of the computer
  jumpers ("najsłabszy" to "super"), the part names of the outfit editor.
- Numbers and limits that the player can act on are given ("Na start jest 16 sekund.", "(100)"); internal
  thresholds are not.
- One term for one thing (section 6). A new term goes into the glossary first.
- A full stop after every sentence; none after a label or a heading.

## 5. Write this instead of that

| Instead of | Write | Why |
| --- | --- | --- |
| Dotknij jeszcze raz „Na pewno usunąć?”, żeby usunąć. | Usuniesz, gdy jeszcze raz wybierzesz „Na pewno usunąć?”. | an order and a word for one kind of device; this one fits mouse, touch and keyboard |
| Kliknij lewym przyciskiem myszy, gdy wiatr ci odpowiada. | Gdy wiatr ci odpowiada, klikasz lewym przyciskiem myszy i skoczek rusza. | says what the player does and what follows instead of ordering it |
| Wystarczy kliknąć ikonę „Zainstaluj” w pasku adresu… | Kliknij ikonę „Zainstaluj” w pasku adresu… | a step for one platform is read alone and may give the order |
| Zapisano plik z powtórkami. | Plik z powtórkami jest gotowy: przeglądarka go zapisze albo zapyta, gdzie go zapisać. | true even when the save dialog is cancelled |
| Skoczni tej powtórki nie ma w grze: wczytaj pliki DSJ2 na ekranie „Więcej”. | Skoczni tej powtórki nie ma w grze: skocznie z DSJ2 pojawią się po wczytaniu plików DSJ2 na ekranie „Więcej”. | what the files bring instead of an order, with the subject named |
| Usuń starsze, żeby zachować nowe. | Żeby zachować nowe, wystarczy usunąć starsze. | the goal first, then the one step |
| Dsj.dat jest opcjonalny: daje nazwy z Twojej wersji gry. | Dsj.dat nie jest konieczny, ale daje nazwy skoczni z twojej wersji gry. | everyday word, small "twojej", says which names |
| Na pewno usunąć 2? | Na pewno usunąć 2 powtórki? | names what is removed, in the right form |

## 6. Words

| Term | Meaning, and how it is used |
| --- | --- |
| skocznia | a hill; "skocznie z DSJ2" (short: "Z DSJ2") are the original's, "skocznie własne" ("Własne") are the game's own |
| punkt K | the hill's construction point; in a label joined to the number: "Ćwiczebna K90" |
| belka, najazd, próg, wybicie, lot, lądowanie, wybieg | the phases of a jump, as the bar of the jump view names them |
| telemark | the landing with one foot ahead of the other; "Telemark" with a capital is the game |
| lądowanie na dwie nogi | the safer landing with lower style marks; never "na dwóch nogach" |
| noty, noty za styl | the judges' style marks; "wynik" or "punkty" ("pkt") is the total |
| powtórka | a replay; "zachować" keeps it for good, "wczytać" reads one from a file, "obejrzeć" plays it |
| wyzwanie dnia | one hill and the same wind for everybody for a day, with a table kept by the server; "Wyzwanie dnia" in the menu |
| próba | one of the three jumps of a day in the challenge; it is used once the jumper leaves the takeoff |
| rekord na tym urządzeniu | the hill record the game keeps; never a world record |
| zawody | what the player sets up in "Indywidualne" or "Drużynowe": one competition, a world cup or a team cup |
| konkurs, seria | one competition of two rounds; "1. seria", "2. seria" |
| Puchar Świata, Puchar Drużynowy, Podwójny Puchar | the cups of several competitions; "Pucharu", "Pucharze" with a capital |
| plastron | the bib over the jumper's suit; the leader of a World Cup, or every jumper of the leading team, jumps in a yellow one ("w żółtym plastronie") |
| duch rekordu | the see-through jumper that repeats the hill record on this device beside a training jump |
| suwak powtórki | the slider under the picture of a replay that moves it to any moment |
| zawodnik, skoczek, gracz, rywale komputerowi | anyone on a list, the figure on the hill, a human player, the computer jumpers |
| pliki DSJ2 | the player's own Dsj.exe, Dsj.dat and Dsj.ver, from Deluxe Ski Jump 2 ("DSJ2"); "pliki gry" mean only Telemark's own files that the browser keeps |
| menu główne | the start screen; its items are named as shown: "Wyzwanie dnia", "Indywidualne", "Drużynowe", "Trening", "Powtórki", "Strój", "Jak skakać", "Ustawienia", "Więcej", "Wyłącz grę" |
| Więcej | the screen of the main menu with "Wczytaj pliki DSJ2", "Gra jako aplikacja", "O grze", the link to DSJ2, "Prywatność", "Kod źródłowy" and "Wstecz"; the DSJ2 files can also be loaded on the training screen |
| Prywatność | the screen about the player's data, opened from "Więcej"; the same text stands under the questions about data |
| menu skoku | the menu over the jump, opened with Esc or the pause button |

Names: "Telemark" (inflected: "Telemarka", "Telemarku"), "Deluxe Ski Jump 2" or "DSJ2", "Jussi Koskela", browsers and
systems as their makers write them ("Chrome", "Edge", "Firefox", "Safari", "macOS").

## 7. Spelling and typography

Polish defaults apply; Telemark departs from them in these points:

- No em dash anywhere (CI checks it); an aside takes a colon or a new sentence.
- Switches end with "wł." or "wył." after a colon: "Dźwięk: wł.".
- The picture of the jump is drawn in the capitals of the pixel font, with its own small units ("98,5 ｍ"), and keeps
  three dots for an ellipsis ("ZAPISUJĘ..."), because the pixel font has no "…". Interface text uses "…".
- Texts shown in a frame carry the marks of `src/ui/typeset.ts`: "|" where a long word may be divided and "~" after a
  one-letter word; the tests in `ui-text.test.ts` say which texts need them.

## 8. Errors, empty states, confirmations

- **Error**: what happened, then what the player can do. "Nie udało się pobrać nowej wersji: możesz spróbować
  później." When the cause cannot be known, give the likely ones: "Może nie ma połączenia albo brakuje
  miejsca na dysku."
- **Missing files**: what is missing and where it comes from, with the subject named after a colon. "Skoczni tej
  powtórki nie ma w grze: skocznie z DSJ2 pojawią się po wczytaniu plików DSJ2 na ekranie „Więcej”." A promise only where
  it holds: an own hill that this version no longer has is not promised back.
- **Empty state**: what is missing; the screen's intro and its button say how to fill it. "Nie ma jeszcze
  zapisanych powtórek."
- **Confirmation**: a destructive button asks in place, naming what it removes ("Na pewno usunąć 1 powtórkę?"); the
  note under it says how to confirm, and its accessible name names the item ("Na pewno usunąć powtórkę Ćwiczebna
  K90?").
- **Waiting and offline**: calm, with the condition that ends it. "Powtórki jeszcze się wczytują; za chwilę możesz
  spróbować ponownie."

## 9. Good and bad examples

| Screen | Bad | Good | What changed |
| --- | --- | --- | --- |
| Jak skakać, touch | Gdy pojawią się noty, dotknij pola L. | Gdy pojawią się noty, dotykasz pola L i przechodzisz do następnego skoku. | says what the touch does |
| Jak skakać, tilt | Obracaj telefon do siebie i od siebie: skoczek pochyla się… | Telefon obracasz do siebie i od siebie, a skoczek pochyla się… | a description, not an order |
| Zawody | Zaznacz co najmniej jedną skocznię. | Do zawodów potrzebna jest co najmniej jedna skocznia. | says what is missing |
| Skok, nowa wersja | Zamknij grę całkowicie… i uruchom ją ponownie, żeby się zainstalowała. | Zainstaluje się, gdy zamkniesz grę całkowicie… i uruchomisz ją ponownie. | the result first, the player's step as a condition |
| Skok, telefon pionowo | Obróć telefon poziomo: więcej miejsca na skok. | Gdy obrócisz telefon poziomo, będzie więcej miejsca na skok. | a suggestion, the game plays either way |
| Gra jako aplikacja | Pierwszy raz otwórz ją z siecią, żeby pobrała się w całości. | Za pierwszym razem potrzebuje połączenia, żeby pobrać się w całości. | states the need, not an order |
| Menu główne, aktualizacja | Nie udało się zainstalować: spróbuj ponownie. | Nie udało się zainstalować: możesz spróbować jeszcze raz. | an error with an offer |
| Pliki gry | Wybierz jeszcze Dsj.exe: w nim są skocznie. | Skocznie są w Dsj.exe: wystarczy wybrać jeszcze ten plik. | the reason first, then the one step |
