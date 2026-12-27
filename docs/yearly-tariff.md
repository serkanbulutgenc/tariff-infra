# Yearly tariff: checklist

For the new Cetvel Sürümü each January, done from the panel (Yönetim → Tarife
işlemleri, ADR 0002). `<Y>` is the new year. Server details are in
[server-setup.md](server-setup.md).

## 1. Before the new files are out

- [ ] **Restore rehearsal** on the newest data, on the server:

  ```sh
  cd ~/tariff-infra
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
- [ ] List this year's hand edits of names, rates, Ölçü Birimi and Kanuni Vergi
  Haddi. They do **not** carry to `<Y>`; only Açıklama edits do. The panel shows
  history item by item only, so ask the database, on the server:

  ```sh
  docker exec tariff-tariff-postgres-1 psql -U tariff -d tariff -c "select c.code, c.section_no, c.field, c.group_code, c.old, c.new from tariff_correction c join tariff_edition e on e.id = c.edition_id where e.year = <Y - 1> and c.field <> 'description' order by 1, 2, 3, c.created_at"
  ```

## 2. Collect the sources

- [ ] TGTC sheets, one per Fasıl, in `"<Y> TGTC"`
- [ ] Fasıl notes, in `"<Y> FASIL NOTLARI"`
- [ ] İthalat Rejimi Kararı lists I–IV and "İçindekiler ve Kısaltmalar"
- [ ] Check that each file is really the `<Y>` edition (see the 2026 note below)

## 3. Build the four files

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
| `tree.json` | none | **No.** See below. |
| `rates.csv`, `groups.csv` | `fix/gen_rates.py <tree.json> <out dir>` | After edits |
| `items.csv` | `python -m tools.extract_items <sources> <tree.json> <out>` in tariff-back | Yes |

`fix/` is `~/Documents/TariffApp/fix/`. It is in no repository.

### The tree

`fix_tree.py` does not build a tree. It repairs one existing `tariff_tree.json`
and names the 2026 chapters it repairs (24, 95, 97, Bölüm 4). Settle where the
`<Y>` tree comes from before the files are out.

`tgtc.py` can build a Fasıl's subtree from its `.xls` sheet. On the 2026 sources
it built 98 of 99 Fasıllar (no sheet was found for 98). In 88 of them the set of
GTİP codes matched `tariff_tree_fixed.json`, and 213 of the 15,668 shared codes
had a different name. The hierarchy was not compared. A builder for the whole tree
from the sheets looks possible but is not written, and these differences would
have to be explained first. It would also need the Bölüm and Fasıl names
(`Sections.csv`, `Chapters.csv`).

### `gen_rates.py`: edit before running

- [ ] `BASE` (the folder of the lists), and the list file names (I, II 04-24, III,
  IV)
- [ ] `GROUPS`: a new country or agreement column needs a new group
- [ ] In `tgtc.py`, `TGTC` (the sheets folder), if it is used
- [ ] Column layouts (`I_COLS`, `II_AGRI`, `II_IND`, `III`, `IV`, `IV_EMY`) against
  the new sheets' headers. Only some columns are checked by the script, so a new
  or moved country column can pass unnoticed.
- [ ] `II S*Liste*` is matched case-sensitively: an industrial list named
  "sayılı" with a small s is skipped.
- [ ] In the output, "codes not in tree", "duplicates" and "tree GTİP without any
  rate / without DU" must all be empty.

### 2026 note: the tree and the sheets disagree

97 GTİP codes of the 2026 tree are not in the Fasıl sheets, and the sheets have
50 that are not in the tree. So those 97 get no Ölçü Birimi or Kanuni Vergi Haddi
from `items.csv`. At least Fasıl 95's sheet is the 2025 one (`fix_tree.py`).

## 4. Load, in this order

Read each dry run's report before importing. Do not deploy while a job runs.

- [ ] Upload all four files (`rates.csv` and `groups.csv` together)
- [ ] Tarife ağacı: Dene, then Taslağa aktar
- [ ] Oranlar: Dene, then Taslağa aktar
- [ ] Kalem bilgileri: Dene, then Taslağa aktar. It is inside the Yayınla step,
  below the publish button: do it **before** publishing. Importing the tree again
  means importing the rates and items again.

## 5. Publish: not before 1 January

Publishing makes `<Y>` public at once.

- [ ] `tariff-tariff-elasticsearch-1` is healthy (`docker ps`)
- [ ] "Yayınla", type the year, enter a fresh authenticator code
- [ ] On the live site: the home page, a search (`cay` finds `çay`), a few GTİP
  pages, and the calculator checked by hand
- [ ] If something is wrong: "Bu sürüme dön" on the previous year

## 6. After

- [ ] Keep the four files, their sources and the `fix/` scripts somewhere outside
  the laptop and the server
- [ ] Delete the uploads in the panel
