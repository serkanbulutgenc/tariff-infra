# Yearly tariff: checklist

For the new Cetvel Sürümü each January, done from the panel (Yönetim → Tarife
işlemleri, ADR 0002). `<Y>` is the new year. Server details are in
[server-setup.md](server-setup.md).

## 1. Before the new files are out

- [ ] **Restore rehearsal** on the newest data, on the server:

  ```sh
  cd ~/services/tariff-infra
  ./scripts/backup.sh
  ./scripts/restore.sh <BACKUP_DIR>/nightly-<UTC time>.dump
  docker exec tariff-tariff-postgres-1 psql -U tariff -d tariff_restore -c 'select count(*) from tariff_node'
  docker exec tariff-tariff-postgres-1 psql -U tariff -d tariff -c 'select count(*) from tariff_node'
  docker exec tariff-tariff-postgres-1 psql -U tariff -d postgres -c 'drop database tariff_restore'
  ```

  `BACKUP_DIR` is in `~/tariff/server.env`. The two counts must match.
- [ ] **Panel dry run on the server** with this year's three files, typed year
  `<Y>`: upload, then "Dene" on the tree. It writes nothing. **Do not press
  "Taslağa aktar"** (it would make a `<Y>` draft from this year's tree), and
  delete the upload under Geçmiş straight afterwards. This does not test the
  rates file, the one that needs the most memory: it cannot be tried until a tree
  is imported.
- [ ] **Dispatch token**: find the expiry of `tariff-infra-dispatch` (GitHub →
  Settings → Developer settings), put it in the calendar a week early, and renew
  it in the `TARIFF_INFRA_DISPATCH_TOKEN` secret of tariff-back and tariff-front.
- [ ] Save this year's hand edits of names, rates, Ölçü Birimi, Kanuni Vergi
  Haddi and Ülke memberships. They do **not** carry to `<Y>`; only Açıklama edits
  do. On the server:

  ```sh
  ~/services/tariff-infra/scripts/save-hand-edits.sh <Y - 1>
  ```

  Copy the two files in `~/tariff/hand-edits` off the server. `…-net.csv` lists
  what to check against the `<Y>` sources after the import: redo only what is
  still wrong, since the new lists may have changed it. Open it with the code
  column as text, or the leading zeros are lost. Run it **again just before
  publishing**, to catch later edits.

## 2. Collect the sources

- [ ] TGTC sheets, one per Fasıl, in `"<Y> TGTC"`
- [ ] Fasıl notes, in `"<Y> FASIL NOTLARI"`
- [ ] İthalat Rejimi Kararı lists I–IV, "İçindekiler ve Kısaltmalar" and EK-1
  (GTS countries). The Ministry publishes them as one zip, "Ekler için
  tıklayınız", on its consolidated İthalat Rejimi Kararı page at ticaret.gov.tr
- [ ] Check that each file is really the `<Y>` edition (see the 2026 note below)

## 3. Build the files

Put the `<Y>` source folders under a new parent folder, apart from last year's.
`extract_items` needs exactly one `… TGTC` and one `… FASIL NOTLARI` folder in it,
and is run from an up-to-date tariff-back `main`. Give `gen_rates.py` a new output
folder: it writes its files even when its checks report problems, and pointed at
`fix/` it overwrites last year's.

The builders need `xlrd`, `openpyxl` and `python-docx`:

```sh
python3 -m venv ~/.venvs/tariff && ~/.venvs/tariff/bin/pip install xlrd openpyxl python-docx
```

| File | Builder | Ready for a new year? |
|---|---|---|
| `tree.json` | `python -m tools.build_tree <sources> <last tree.json> <out>` in tariff-back | Yes, if the sheets are current |
| `rates.csv`, `groups.csv`, `members.csv` | `fix/gen_rates.py <tree.json> <out dir>` | After edits |
| `items.csv` | `python -m tools.extract_items <sources> <tree.json> <out>` in tariff-back | Yes |

`fix/` is `~/Documents/TariffApp/fix/`. It is in no repository.

### The tree

`build_tree` builds each Fasıl from its sheet in `… TGTC`, and takes the Bölümler,
the Fasıllar and their names from last year's tree (for 2027,
`fix/tariff_tree_fixed.json`). On an error it writes nothing. Do not patch its
output: correct a copy of the sheet and run it again.

- [ ] In its summary, read the new and gone codes, the changed names, the names
  with a garbled sign (`£` for `≤`, `oC` for `°C`), the words it joined across
  lines, and the sheets not named for the new year (a hint only).
- [ ] Run the rates dry run. "Ağaçta GTİP yaprağı olmayan Kod" and "DU satırı
  olmayan GTİP" mean a sheet lags behind the rate lists: get the current sheet of
  that Fasıl.

`fix/fix_tree.py` was the 2026 repair and is not needed for a new year.

### `gen_rates.py`: edit before running

- [ ] `BASE` (the folder of the lists), and the list file names (I, II 04-24, III,
  IV)
- [ ] `GROUPS`: a new country or agreement column needs a new group, and its
  members in `membership()`
- [ ] In `tgtc.py`, `TGTC` (the sheets folder), if it is used
- [ ] Column layouts (`I_COLS`, `II_AGRI`, `II_IND`, `III`, `IV`, `IV_EMY`) against
  the new sheets' headers. Only some columns are checked by the script, so a new
  or moved country column can pass unnoticed.
- [ ] `II S*Liste*` is matched case-sensitively: an industrial list named
  "sayılı" with a small s is skipped.
- [ ] In the output, "codes not in tree", "duplicates" and "tree GTİP without any
  rate / without DU" must all be empty.

### Check the membership

`members.csv` says which Ülke is in which Menşe Grubu (ADR 0007). Nothing carries
over from last year, hand edits included. `gen_rates.py` stops on a country name
it does not know: add the name, spelled as the source writes it, to `NAMES` with
its code from tariff-back's `apps/tariff/countries.csv`. It does not notice every
change in the sources, so check each of these against the `<Y>` sources:

- [ ] **Kısaltmalar**: the TPS-OIC, D-8 and list II industry column "1" country
  lists, and what each column number means. D-8 names Egypt only to leave it out.
- [ ] **Column headers** of lists I–IV: the groups that pool several countries are
  written into `membership()`, not read from the sheets. When the script stops on
  such a header, update `membership()` as well as `CHECK`.
- [ ] **EK-1**: all three tables (GYÜ, ÖTDÜ, EAGÜ), both country columns, and the
  footnote. Excluded sectors become the member's note.
- [ ] **EU members**: `EU` in the script against the
  [official list](https://european-union.europa.eu/principles-countries-history/eu-countries_en)
  (two pages), and `EFTA` against the Kısaltmalar.
- [ ] Explain every group reported with no members. In 2026 only `OTDU` has none:
  EK-1's ÖTDÜ table is empty.
- [ ] Compare the member count of each group with last year's.

### 2026 note: some sheets are out of date

Built from the 2026 sources, 88 of 99 Fasıllar have the same codes as the 2026
tree at every level, 85 of them in the same hierarchy (in 04, 27 and 73 the build
follows the sheet's dashes). In 07 the sheet writes `0702.00`, so the build has
an Alt Pozisyon `070200` where the tree has the Pozisyon `0702`; write `07.02` in
a copy of the sheet to keep it. Fasıllar 28, 32, 38, 39, 48, 83, 84, 85, 87 and 95
differ in their GTİPs: 97 codes of the tree are not in the sheets, and the sheets have 50 that
are not in the tree. The 2026 `rates.csv` does not fit the built tree (679 rows
with no code, 50 GTİPs without a rate), and those 97 codes get no Ölçü Birimi or
Kanuni Vergi Haddi from `items.csv`.

## 4. Load, in this order

Read each dry run's report before importing. Do not deploy while a job runs.

- [ ] Upload all five files (`rates.csv`, `groups.csv` and `members.csv` together)
- [ ] Tarife ağacı: Dene, then Taslağa aktar
- [ ] Oranlar: Dene, then Taslağa aktar. This also loads `members.csv`; read the
  member count per group. To load the membership alone later, use the "Üyelik
  yükleme" tab
- [ ] Kalem bilgileri: Dene, then Taslağa aktar. It is inside the Yayınla step,
  below the publish button: do it **before** publishing. Importing the tree again
  means importing the rates and items again.

- [ ] Check the automatic links (Atıf) of the draft, and compare the Açıklamalar
  listed as linked or unlinked by hand with the new notes:
  `docker exec tariff-tariff-django-1 python manage.py report_atiflar --year <Y>`

## 5. Publish: not before 1 January

Publishing makes `<Y>` public at once.

- [ ] `tariff-tariff-elasticsearch-1` is healthy (`docker ps`)
- [ ] "Yayınla", type the year, enter a fresh authenticator code
- [ ] On the live site: the home page, a search (`cay` finds `çay`), a few GTİP
  pages, and the calculator checked by hand
- [ ] If something is wrong: "Bu sürüme dön" on the previous year

## 6. After

- [ ] Keep the five files, their sources and the `fix/` scripts somewhere outside
  the laptop and the server
- [ ] Delete the uploads in the panel
