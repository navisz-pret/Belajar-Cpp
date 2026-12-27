// =====================================================================
// Dinas_kai.gs - HUD Dinas Kereta Universal (Tema Putih + Biru Gelap KAI)
// Fitur:
// 1. Edit Session: Kode KA, Nama KA, Relasi, Tambah/Hapus Stasiun
// 2. Validasi wajib nama stasiun (tidak boleh kosong)
// 3. Simpan & muat data sesi via Soup (Save/Load Session)
// 4. Pencocokan nama stasiun ke Trackmark di rute & ceklis waktu aktual
// 5. HUD Browser HTML: header/footer biru gelap (#102542), logo KAI, body putih
// =====================================================================

include "ScenarioBehavior.gs"
include "World.gs"
include "Trackmark.gs"
include "Train.gs"
include "Browser.gs"
include "Soup.gs"

// Mirip struct pada C++ untuk menyimpan data tiap stasiun
class StationItem {
  public string name = "";
  public string sched = "00:00";
  public string actual = "--:--";
  public bool checked = false;
  public bool tmFound = false;
  public Trackmark tm = null;
};

class DinasKaiRule isclass ScenarioBehavior {
  // Informasi dinasan kereta (berlaku umum untuk semua KA)
  string trainCode = "000";
  string trainName = "Dinas KA";
  string relation = "Stasiun Asal - Stasiun Tujuan";

  // Pengaturan tampilan & deteksi Trackmark
  bool minimized = false;
  bool autoCheckOnArrival = false;
  float triggerRadius = 150.0; // meter

  // Pesan validasi saat Edit Session
  string validationMsg = "";

  // Array dinamis daftar stasiun (mirip std::vector<StationItem>)
  StationItem[] stations = new StationItem[0];

  // State runtime saat Mode Drive
  Browser hudBrowser = null;
  bool isDriving = false;

  // -------------------------------------------------------------------
  // Inisialisasi awal rule
  // -------------------------------------------------------------------
  public void Init(Asset asset) {
    inherited(asset);
    if (stations.size() == 0) {
      AddStation("Stasiun_Awal", "08:00");
      AddStation("Stasiun_Tujuan", "10:00");
    }
  }

  // -------------------------------------------------------------------
  // Operasi array stasiun: Tambah, Hapus, dan Validasi Wajib Bernama
  // -------------------------------------------------------------------
  void AddStation(string stName, string stSched) {
    StationItem item = new StationItem();
    item.name = stName;
    item.sched = stSched;
    item.actual = "--:--";
    item.checked = false;
    item.tmFound = false;
    item.tm = null;
    stations[stations.size()] = item;
  }

  void RemoveStationAt(int index) {
    // Sisakan minimal 1 stasiun agar tabel tidak kosong
    if (stations.size() <= 1) {
      validationMsg = "Minimal harus ada 1 stasiun.";
      return;
    }
    if (index < 0 or index >= stations.size()) {
      return;
    }

    StationItem[] nextArr = new StationItem[stations.size() - 1];
    int k = 0;
    int i;
    for (i = 0; i < stations.size(); i++) {
      if (i != index) {
        nextArr[k] = stations[i];
        k++;
      }
    }
    stations = nextArr;
    validationMsg = "";
  }

  bool HasEmptyStationName() {
    int i;
    for (i = 0; i < stations.size(); i++) {
      if (stations[i].name == "") {
        return true;
      }
    }
    return false;
  }

  // -------------------------------------------------------------------
  // Simpan & Muat Data Sesi ke Soup (saat Save Session / Load Session)
  // -------------------------------------------------------------------
  public Soup GetProperties(void) {
    Soup soup = inherited();
    soup.SetNamedTag("train_code", trainCode);
    soup.SetNamedTag("train_name", trainName);
    soup.SetNamedTag("relation", relation);
    soup.SetNamedTag("trigger_radius", triggerRadius);
    soup.SetNamedTag("auto_check", autoCheckOnArrival ? 1 : 0);
    soup.SetNamedTag("station_count", stations.size());

    int i;
    for (i = 0; i < stations.size(); i++) {
      string idx = (string)i;
      soup.SetNamedTag("st_name_" + idx, stations[i].name);
      soup.SetNamedTag("st_sched_" + idx, stations[i].sched);
    }
    return soup;
  }

  public void SetProperties(Soup soup) {
    inherited(soup);
    if (soup == null) {
      return;
    }

    string vCode = soup.GetNamedTag("train_code");
    string vName = soup.GetNamedTag("train_name");
    string vRel = soup.GetNamedTag("relation");
    if (vCode != "") trainCode = vCode;
    if (vName != "") trainName = vName;
    if (vRel != "") relation = vRel;

    triggerRadius = soup.GetNamedTagAsFloat("trigger_radius", 150.0);
    autoCheckOnArrival = (soup.GetNamedTagAsInt("auto_check", 0) == 1);

    int count = soup.GetNamedTagAsInt("station_count", 0);
    if (count > 0) {
      stations = new StationItem[0];
      int i;
      for (i = 0; i < count; i++) {
        string idx = (string)i;
        string n = soup.GetNamedTag("st_name_" + idx);
        string s = soup.GetNamedTag("st_sched_" + idx);
        AddStation(n, s);
      }
    }
  }

  // -------------------------------------------------------------------
  // Antarmuka Mode Edit Session di dalam game
  // -------------------------------------------------------------------
  public string GetDescriptionHTML(void) {
    string html = "<font color='#FFFFFF'>";
    html = html + "<b>KA " + trainCode + " - " + trainName + "</b><br>";
    html = html + "<small>Relasi: " + relation + "</small><br>";
    html = html + "<small>Radius Trackmark: " + (string)((int)triggerRadius) + " m | Auto-Ceklis: " + (autoCheckOnArrival ? "ON" : "OFF") + "</small><br>";
    html = html + "<a href='live://property/edit_train'>[Edit Info KA]</a> ";
    html = html + "<a href='live://property/toggle_auto'>[Toggle Auto-Ceklis]</a> ";
    html = html + "<a href='live://property/add_station'>[+ Tambah Stasiun]</a><br><br>";

    if (validationMsg != "") {
      html = html + "<font color='#FCA5A5'><b>Peringatan: " + validationMsg + "</b></font><br>";
    }

    html = html + "<table width='100%' cellpadding='2' cellspacing='0'>";
    int i;
    for (i = 0; i < stations.size(); i++) {
      string idx = (string)i;
      string displayName = (stations[i].name == "") ? "<font color='#FCA5A5'><i>[WAJIB DIISI]</i></font>" : stations[i].name;
      html = html + "<tr>";
      html = html + "<td>" + (string)(i + 1) + ". " + displayName + " (" + stations[i].sched + ")</td>";
      html = html + "<td align='right'>";
      html = html + "<a href='live://property/edit_st_" + idx + "'>[Edit]</a> ";
      html = html + "<a href='live://property/del_st_" + idx + "'>[Hapus]</a>";
      html = html + "</td>";
      html = html + "</tr>";
    }
    html = html + "</table>";
    html = html + "</font>";
    return html;
  }

  public string GetPropertyType(string p_propertyID) {
    if (p_propertyID == "edit_train" or
        p_propertyID == "toggle_auto" or
        p_propertyID == "add_station" or
        Str.StartsWith(p_propertyID, "edit_st_") or
        Str.StartsWith(p_propertyID, "del_st_")) {
      return "link";
    }
    return inherited(p_propertyID);
  }

  public void LinkPropertyValue(string p_propertyID) {
    if (p_propertyID == "add_station") {
      // Kosongkan nama awal agar pembuat sesi wajib mengisi nama stasiun
      AddStation("", "00:00");
      validationMsg = "Ada stasiun baru yang namanya wajib diisi.";
    } else if (p_propertyID == "toggle_auto") {
      autoCheckOnArrival = !autoCheckOnArrival;
    } else if (Str.StartsWith(p_propertyID, "del_st_")) {
      string numStr = p_propertyID[7, p_propertyID.size()];
      RemoveStationAt(Str.ToInt(numStr));
    } else if (Str.StartsWith(p_propertyID, "edit_st_")) {
      // Contoh siklus cepat/pengeditan awal; bisa dikembangkan dengan dialog/string property
      string numStr = p_propertyID[8, p_propertyID.size()];
      int idx = Str.ToInt(numStr);
      if (idx >= 0 and idx < stations.size()) {
        if (stations[idx].name == "") {
          stations[idx].name = "Stasiun_" + (string)(idx + 1);
          validationMsg = "";
        }
      }
    } else {
      inherited(p_propertyID);
    }

    if (HasEmptyStationName()) {
      validationMsg = "Nama stasiun wajib diisi sebelum memakai sesi!";
    } else {
      validationMsg = "";
    }
  }

  // -------------------------------------------------------------------
  // Pencocokan Nama Stasiun ke Trackmark di Rute
  // -------------------------------------------------------------------
  void MatchTrackmarksInRoute() {
    Trackmark[] tms = World.GetTrackmarkList();
    int i, j;
    for (i = 0; i < stations.size(); i++) {
      stations[i].tm = null;
      stations[i].tmFound = false;

      string target = Str.ToLower(stations[i].name);
      if (target == "") {
        continue;
      }

      for (j = 0; j < tms.size(); j++) {
        if (tms[j] != null and Str.ToLower(tms[j].GetName()) == target) {
          stations[i].tm = tms[j];
          stations[i].tmFound = true;
          break;
        }
      }
    }
  }

  string GetGameClockHHMM() {
    float t = World.GetGameTime();
    int totalMinutes = (int)(t * 1440.0);
    int hh = (totalMinutes / 60) % 24;
    int mm = totalMinutes % 60;
    string sh = (hh < 10 ? "0" : "") + (string)hh;
    string sm = (mm < 10 ? "0" : "") + (string)mm;
    return sh + ":" + sm;
  }

  void MarkStationChecked(int idx) {
    if (idx < 0 or idx >= stations.size()) {
      return;
    }
    if (!stations[idx].checked) {
      stations[idx].checked = true;
      stations[idx].actual = GetGameClockHHMM();
    }
  }

  void CheckPlayerTrainProximity() {
    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == null) {
      return;
    }

    int i;
    for (i = 0; i < stations.size(); i++) {
      StationItem st = stations[i];
      if (!st.checked and st.tm != null) {
        float dist = playerTrain.GetDistanceTo(st.tm);
        if (dist >= 0.0 and dist <= triggerRadius) {
          if (autoCheckOnArrival) {
            MarkStationChecked(i);
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------
  // Render HUD Browser HTML (Putih + Biru Gelap #102542 + Logo KAI)
  // -------------------------------------------------------------------
  int CountCheckedStations() {
    int total = 0;
    int i;
    for (i = 0; i < stations.size(); i++) {
      if (stations[i].checked) {
        total++;
      }
    }
    return total;
  }

  string BuildHudHTML() {
    string html = "<html><body>";
    html = html + "<table width='100%' bgcolor='#FFFFFF' cellpadding='4' cellspacing='0'>";

    // Header atas: Biru Gelap (#102542) + Logo KAI di kiri + tombol Min/Max di kanan
    html = html + "<tr bgcolor='#102542'>";
    html = html + "<td width='48' align='center' valign='middle'>";
    html = html + "<img src='Logo_PT_KAI_2020.tga' width='40' height='24'>";
    html = html + "</td>";
    html = html + "<td>";
    html = html + "<font color='#FFFFFF'><b>KA " + trainCode + " - " + trainName + "</b></font><br>";
    html = html + "<font color='#CBD5E1'><small>Relasi: " + relation + "</small></font>";
    html = html + "</td>";
    html = html + "<td width='44' align='right' valign='middle'>";
    html = html + "<a href='live://hud/toggle_min'><font color='#FFFFFF'><b>" + (minimized ? "[+]" : "[-]") + "</b></font></a>";
    html = html + "</td>";
    html = html + "</tr>";

    // Badan utama: Putih (#FFFFFF)
    if (!minimized) {
      html = html + "<tr bgcolor='#E2E8F0'>";
      html = html + "<td><font color='#0F172A'><b>Stasiun</b></font></td>";
      html = html + "<td><font color='#0F172A'><b>Jadwal</b></font></td>";
      html = html + "<td><font color='#0F172A'><b>Aktual</b></font></td>";
      html = html + "<td align='center'><font color='#0F172A'><b>Ceklis</b></font></td>";
      html = html + "</tr>";

      int i;
      for (i = 0; i < stations.size(); i++) {
        StationItem st = stations[i];
        string tmTag = st.tmFound ? "" : " <font color='#B45309'><small>(no-TM)</small></font>";
        string actionCell = "";

        if (st.checked) {
          actionCell = "<font color='#15803D'><b>[v] OK</b></font>";
        } else {
          actionCell = "<a href='live://hud/check_" + (string)i + "'><font color='#102542'><b>[Ceklis]</b></font></a>";
        }

        html = html + "<tr bgcolor='#FFFFFF'>";
        html = html + "<td><font color='#0F172A'>" + st.name + "</font>" + tmTag + "</td>";
        html = html + "<td><font color='#334155'>" + st.sched + "</font></td>";
        html = html + "<td><font color='#15803D'><b>" + st.actual + "</b></font></td>";
        html = html + "<td align='center'>" + actionCell + "</td>";
        html = html + "</tr>";
      }
    }

    // Footer bawah: Biru Gelap (#102542)
    html = html + "<tr bgcolor='#102542'>";
    html = html + "<td colspan='4' align='center'>";
    html = html + "<font color='#FFFFFF'><small>";
    html = html + "Ceklis: " + (string)CountCheckedStations() + "/" + (string)stations.size();
    html = html + " | Jam: " + GetGameClockHHMM();
    html = html + "</small></font>";
    html = html + "</td>";
    html = html + "</tr>";

    html = html + "</table>";
    html = html + "</body></html>";
    return html;
  }

  void UpdateHudView() {
    if (hudBrowser != null) {
      hudBrowser.LoadHTMLString(GetAsset(), BuildHudHTML());
    }
  }

  // -------------------------------------------------------------------
  // Penanganan Event Klik pada HUD Browser
  // -------------------------------------------------------------------
  void HandleBrowserURL(Message msg) {
    string url = msg.minor;
    if (url == "live://hud/toggle_min") {
      minimized = !minimized;
      UpdateHudView();
    } else if (Str.StartsWith(url, "live://hud/check_")) {
      string idxStr = url[15, url.size()];
      MarkStationChecked(Str.ToInt(idxStr));
      UpdateHudView();
    }
  }

  // -------------------------------------------------------------------
  // Loop Utama Saat Mode Drive (Pengganti int main + sleep)
  // -------------------------------------------------------------------
  thread void DriveLoop() {
    while (isDriving) {
      CheckPlayerTrainProximity();
      UpdateHudView();
      Sleep(1.0);
    }
  }

  public void Pause(bool paused) {
    inherited(paused);
    if (!paused and !isDriving) {
      if (HasEmptyStationName()) {
        Interface.Exception("Dinas KAI HUD: Ada nama stasiun yang masih kosong!");
      }
      isDriving = true;
      MatchTrackmarksInRoute();

      if (hudBrowser == null) {
        hudBrowser = Constructors.NewBrowser();
        hudBrowser.SetWindowRect(16, 16, 420, 290);
        AddHandler(this, "Browser-URL", "", "HandleBrowserURL");
      }

      UpdateHudView();
      DriveLoop();
    } else if (paused and isDriving) {
      isDriving = false;
    }
  }
};
