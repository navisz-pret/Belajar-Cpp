// =====================================================================
// Kai_Dinas_HUD.gs (v13) - HUD Dinas Kereta Universal (Tema Putih + Biru Gelap KAI)
// =====================================================================

include "ScenarioBehavior.gs"
include "World.gs"
include "MapObject.gs"
include "Train.gs"
include "Vehicle.gs"
include "Trackside.gs"
include "GSTrackSearch.gs"
include "Interface.gs"
include "Signal.gs"
include "Browser.gs"
include "Soup.gs"

class StationItem {
  public string name = "";
  public string actualArrival = "--:--";
  public string actualDeparture = "--:--";
  public bool checked = false;
  public bool wasInside = false;
  public bool startedHere = false; // kereta sudah di sini saat sesi mulai
  public bool autoBlocked = false; // true setelah ceklis dibatalkan manual
  public bool tmFound = false;
  public GameObject tm = null;
};

class DinasKaiRule isclass ScenarioBehavior {
  string trainCode = "KA 123";
  string trainName = "Dinas KA";
  string relation = "Gambir - Manggarai";

  int viewMode = 0;        // 0 = tombol kecil, 1 = panel ringkas, 2 = semua stasiun
  int openMode = 1;        // panel terakhir yang dibuka
  int viewIndex = -1;      // stasiun di mode kecil, -1 = otomatis
  bool handlerAdded = false;
  bool needRematch = false;
  bool signalFacing = true;      // balik lewat menu bila arah sinyal terbaca salah
  Signal watchedSignal = null;   // sinyal terdekat di depan loko
  bool watchedRed = false;
  float watchedDistance = 0.0f;
  string signalInfo = "-";
  Browser tickerBrowser = null;  // jendela teks berjalan
  int tickerPos = 0;
  string tickerText = "Anda adalah prioritas kami - KAI     |     Mudik Ceria Penuh Makna - Selamat Berlibur     |     Jaga keselamatan anda saat perjalanan     |     Semakin Melayani - KAI Services     |    Melayani Lebih Cepat, Lebih Baik - KAI     |    ";
  Train sniffedTrain = null; // kereta yang dipantau sinyal merahnya
  string hudVersion = "v13";
  int hudLeft = 8;
  int hudTop = 70;
  bool autoCheckOnArrival = true;
  bool monitorReverse = true;
  float triggerRadius = 100.0f;

  float maxAllowedSpeedMps = 25.0f;
  bool taspatActiveFlag = false;
  int taspatViolations = 0;
  int signalViolations = 0;
  float violationCooldown = 0.0f;

  string validationMsg = "";
  StationItem[] stations = new StationItem[0];

  Browser hudBrowser = null;
  bool isDriving = false;
  int loopId = 0;
  bool firstScan = true;
  string lastHtml = "";

  // Sesuaikan nama file dan ukuran logo di sini
  string logoLeft = "Logo_PT_KAI_2020.png";
  string logoRight = "Logo_KAI_Services.png";
  int logoWidth = 47;
  int logoHeight = 20;
  int logoRightWidth = 64;   // KAI Services punya ruang kosong lebih besar
  int logoRightHeight = 27;

  string[] codePresets = new string[4];
  string[] namePresets = new string[4];
  string[] relationPresets = new string[4];

  bool StartsWith(string text, string prefix) {
    int pLen = prefix.size();
    if (pLen == 0) {
      return true;
    }
    if (text.size() < pLen) {
      return false;
    }
    return (text[0, pLen] == prefix);
  }

  void InitPresets() {
    codePresets[0] = "KA 123";
    codePresets[1] = "KA 1";
    codePresets[2] = "KA 70";
    codePresets[3] = "KA 121";

    namePresets[0] = "Dinas KA";
    namePresets[1] = "Argo Bromo Anggrek";
    namePresets[2] = "Sembrani";
    namePresets[3] = "Malabar";

    relationPresets[0] = "Gambir - Manggarai";
    relationPresets[1] = "Gambir - Surabaya Pasarturi";
    relationPresets[2] = "Bandung - Malang";
    relationPresets[3] = "Jakarta Kota - Bogor";
  }

  string CyclePreset(string currentVal, string[] list) {
    if (list.size() == 0) {
      return currentVal;
    }
    int i;
    for (i = 0; i < list.size(); i++) {
      if (list[i] == currentVal) {
        return list[(i + 1) % list.size()];
      }
    }
    return list[0];
  }

  void AddStation(string stName) {
    StationItem item = new StationItem();
    item.name = stName;
    stations[stations.size()] = item;
  }

  public void Init(Asset asset) {
    inherited(asset);
    InitPresets();
    if (stations.size() == 0) {
      AddStation("Gambir");
      AddStation("Manggarai");
    }
  }

  void RemoveStationAt(int index) {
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
  }

  void ResetProgress() {
    int i;
    for (i = 0; i < stations.size(); i++) {
      stations[i].checked = false;
      stations[i].wasInside = false;
      stations[i].startedHere = false;
      stations[i].autoBlocked = false;
      stations[i].actualArrival = "--:--";
      stations[i].actualDeparture = "--:--";
    }
    taspatViolations = 0;
    signalViolations = 0;
    taspatActiveFlag = false;
    violationCooldown = 0.0f;
    firstScan = true;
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

  void RefreshValidation() {
    if (HasEmptyStationName()) {
      validationMsg = "Nama stasiun wajib diisi sebelum memakai sesi!";
    } else {
      validationMsg = "";
    }
  }

  string GetSessionStatusText() {
    if (taspatViolations > 0 or signalViolations > 0) {
      return "Pelanggaran";
    }
    return "Aman";
  }

  int GetMaxSpeedKmh() {
    return (int)(maxAllowedSpeedMps * 3.6f + 0.5f);
  }

  int BoolToInt(bool value) {
    if (value) return 1;
    return 0;
  }

  public Soup GetProperties(void) {
    Soup soup = inherited();
    soup.SetNamedTag("train_code", trainCode);
    soup.SetNamedTag("train_name", trainName);
    soup.SetNamedTag("relation", relation);
    soup.SetNamedTag("auto_check", BoolToInt(autoCheckOnArrival));
    soup.SetNamedTag("monitor_reverse", BoolToInt(monitorReverse));
    soup.SetNamedTag("signal_facing", BoolToInt(signalFacing));
    soup.SetNamedTag("max_speed_mps", maxAllowedSpeedMps);
    soup.SetNamedTag("taspat_count", taspatViolations);
    soup.SetNamedTag("signal_count", signalViolations);
    soup.SetNamedTag("station_count", stations.size());

    int i;
    for (i = 0; i < stations.size(); i++) {
      string idx = (string)i;
      soup.SetNamedTag("st_name_" + idx, stations[i].name);
      soup.SetNamedTag("st_checked_" + idx, BoolToInt(stations[i].checked));
      soup.SetNamedTag("st_blocked_" + idx, BoolToInt(stations[i].autoBlocked));
      soup.SetNamedTag("st_real_arr_" + idx, stations[i].actualArrival);
      soup.SetNamedTag("st_real_dep_" + idx, stations[i].actualDeparture);
    }
    return soup;
  }

  public void SetProperties(Soup soup) {
    inherited(soup);
    InitPresets();
    if (soup == null) {
      return;
    }

    string vCode = soup.GetNamedTag("train_code");
    string vName = soup.GetNamedTag("train_name");
    string vRel = soup.GetNamedTag("relation");
    if (vCode != "") trainCode = vCode;
    if (vName != "") trainName = vName;
    if (vRel != "") relation = vRel;

    autoCheckOnArrival = (soup.GetNamedTagAsInt("auto_check", 1) == 1);
    monitorReverse = (soup.GetNamedTagAsInt("monitor_reverse", 1) == 1);
    signalFacing = (soup.GetNamedTagAsInt("signal_facing", 1) == 1);
    maxAllowedSpeedMps = soup.GetNamedTagAsFloat("max_speed_mps", 25.0f);
    taspatViolations = soup.GetNamedTagAsInt("taspat_count", 0);
    signalViolations = soup.GetNamedTagAsInt("signal_count", 0);

    int count = soup.GetNamedTagAsInt("station_count", 0);
    if (count > 0) {
      stations = new StationItem[0];
      int i;
      for (i = 0; i < count; i++) {
        string idx = (string)i;
        string n = soup.GetNamedTag("st_name_" + idx);
        AddStation(n);

        stations[i].checked = (soup.GetNamedTagAsInt("st_checked_" + idx, 0) == 1);
        stations[i].autoBlocked = (soup.GetNamedTagAsInt("st_blocked_" + idx, 0) == 1);
        string realArr = soup.GetNamedTag("st_real_arr_" + idx);
        string realDep = soup.GetNamedTag("st_real_dep_" + idx);
        if (realArr != "") stations[i].actualArrival = realArr;
        if (realDep != "") stations[i].actualDeparture = realDep;
      }
    }
    viewIndex = -1;
    needRematch = true;   // dicocokkan ulang oleh DetectLoop
    RefreshValidation();
  }

  public string GetDescriptionHTML(void) {
    string autoText = "OFF";
    if (autoCheckOnArrival) autoText = "ON";

    string reverseText = "OFF";
    if (monitorReverse) reverseText = "ON";

    string html = "<font color='#FFFFFF'>";
    html = html + "<b>Pengaturan Dinas KA</b><br>";
    html = html + "Kode KA: <b>" + trainCode + "</b> ";
    html = html + "<a href='live://property/input_code'>[Ketik]</a> ";
    html = html + "<a href='live://property/cycle_code'>[Preset]</a><br>";

    html = html + "Nama KA: <b>" + trainName + "</b> ";
    html = html + "<a href='live://property/input_name'>[Ketik]</a> ";
    html = html + "<a href='live://property/cycle_name'>[Preset]</a><br>";

    html = html + "Relasi: <b>" + relation + "</b> ";
    html = html + "<a href='live://property/input_rel'>[Ketik]</a> ";
    html = html + "<a href='live://property/cycle_rel'>[Preset]</a><br>";

    html = html + "Batas cadangan (bila rute tanpa batas): <b>" + (string)GetMaxSpeedKmh() + " km/jam</b> ";
    html = html + "<a href='live://property/input_speed'>[Ketik]</a><br>";

    html = html + "Status: <b>" + GetSessionStatusText() + "</b> | TASPAT: <b>" + (string)taspatViolations + "</b> | Sinyal: <b>" + (string)signalViolations + "</b><br>";
    html = html + "<a href='live://property/toggle_auto'>[Auto-Ceklis: " + autoText + "]</a> ";
    html = html + "<a href='live://property/toggle_reverse'>[Pantau Mundur: " + reverseText + "]</a><br>";
    string facingText = "Normal";
    if (!signalFacing) facingText = "Terbalik";
    html = html + "<a href='live://property/toggle_facing'>[Arah Sinyal: " + facingText + "]</a><br>";
    html = html + "<a href='live://property/add_station'>[+ Tambah Stasiun]</a> ";
    html = html + "<a href='live://property/reset_progress'>[Reset Progres]</a><br><br>";

    if (validationMsg != "") {
      html = html + "<font color='#FCA5A5'><b>Peringatan: " + validationMsg + "</b></font><br>";
    }

    html = html + "<table width='100%' cellpadding='2' cellspacing='0'>";
    int i;
    for (i = 0; i < stations.size(); i++) {
      string idx = (string)i;
      string displayName = "";
      if (stations[i].name == "") {
        displayName = "<font color='#FCA5A5'><i>[WAJIB DIISI]</i></font>";
      } else {
        displayName = "<b>" + stations[i].name + "</b>";
      }

      html = html + "<tr>";
      html = html + "<td>" + (string)(i + 1) + ". " + displayName + "</td>";
      html = html + "<td align='right'>";
      html = html + "<a href='live://property/name_st_" + idx + "'>[Nama]</a> ";
      html = html + "<a href='live://property/del_st_" + idx + "'>[Hapus]</a>";
      html = html + "</td>";
      html = html + "</tr>";
    }
    html = html + "</table></font>";
    return html;
  }

  public string GetPropertyType(string p_propertyID) {
    if (p_propertyID == "input_code" or
        p_propertyID == "input_name" or
        p_propertyID == "input_rel" or
        p_propertyID == "input_speed" or
        StartsWith(p_propertyID, "name_st_")) {
      return "string";
    }
    if (p_propertyID == "cycle_code" or
        p_propertyID == "cycle_name" or
        p_propertyID == "cycle_rel" or
        p_propertyID == "toggle_auto" or
        p_propertyID == "toggle_reverse" or
        p_propertyID == "toggle_facing" or
        p_propertyID == "add_station" or
        p_propertyID == "reset_progress" or
        StartsWith(p_propertyID, "del_st_")) {
      return "link";
    }
    return inherited(p_propertyID);
  }

  public string GetPropertyName(string p_propertyID) {
    if (p_propertyID == "input_code") return "Kode KA";
    if (p_propertyID == "input_name") return "Nama KA";
    if (p_propertyID == "input_rel") return "Relasi KA (Asal - Tujuan)";
    if (p_propertyID == "input_speed") return "Batas Kecepatan (km/jam)";
    if (StartsWith(p_propertyID, "name_st_")) return "Nama Stasiun";
    return inherited(p_propertyID);
  }

  public void SetPropertyValue(string p_propertyID, string p_value) {
    if (p_propertyID == "input_code") {
      if (p_value != "") trainCode = p_value;
    } else if (p_propertyID == "input_name") {
      if (p_value != "") trainName = p_value;
    } else if (p_propertyID == "input_rel") {
      if (p_value != "") relation = p_value;
    } else if (p_propertyID == "input_speed") {
      int kmh = Str.ToInt(p_value);
      if (kmh > 0) maxAllowedSpeedMps = (float)kmh / 3.6f;
    } else if (StartsWith(p_propertyID, "name_st_")) {
      int idx = Str.ToInt(p_propertyID[8, p_propertyID.size()]);
      if (idx >= 0 and idx < stations.size()) {
        stations[idx].name = p_value;
      }
    } else {
      inherited(p_propertyID, p_value);
    }
    RefreshValidation();
  }

  public void LinkPropertyValue(string p_propertyID) {
    InitPresets();

    if (p_propertyID == "cycle_code") {
      trainCode = CyclePreset(trainCode, codePresets);
    } else if (p_propertyID == "cycle_name") {
      trainName = CyclePreset(trainName, namePresets);
    } else if (p_propertyID == "cycle_rel") {
      relation = CyclePreset(relation, relationPresets);
    } else if (p_propertyID == "toggle_auto") {
      autoCheckOnArrival = !autoCheckOnArrival;
    } else if (p_propertyID == "toggle_reverse") {
      monitorReverse = !monitorReverse;
    } else if (p_propertyID == "toggle_facing") {
      signalFacing = !signalFacing;
      watchedSignal = null;
    } else if (p_propertyID == "add_station") {
      AddStation("");
    } else if (p_propertyID == "reset_progress") {
      ResetProgress();
    } else if (StartsWith(p_propertyID, "del_st_")) {
      string numStr = p_propertyID[7, p_propertyID.size()];
      RemoveStationAt(Str.ToInt(numStr));
    } else {
      inherited(p_propertyID);
    }

    RefreshValidation();
  }

  string NormalizeStationKey(string raw) {
    string s = raw;
    Str.ToLower(s);
    string cleaned = "";
    bool prevSpace = false;
    int i;
    for (i = 0; i < s.size(); i++) {
      string ch = s[i, i + 1];
      if (ch == " " or ch == "_" or ch == "-") {
        if (!prevSpace and cleaned.size() > 0) {
          cleaned = cleaned + " ";
          prevSpace = true;
        }
      } else {
        cleaned = cleaned + ch;
        prevSpace = false;
      }
    }
    return cleaned;
  }

  GameObject FindTrackmarkObject(string rawName) {
    if (rawName == "") {
      return null;
    }

    GameObject directObj = Router.GetGameObject(rawName);
    if (directObj != null) {
      return directObj;
    }

    string targetNorm = NormalizeStationKey(rawName);
    string[] candidates = new string[4];
    candidates[0] = targetNorm;

    string underscoreName = "";
    int i;
    for (i = 0; i < targetNorm.size(); i++) {
      string ch = targetNorm[i, i + 1];
      if (ch == " ") {
        underscoreName = underscoreName + "_";
      } else {
        underscoreName = underscoreName + ch;
      }
    }
    candidates[1] = underscoreName;
    candidates[2] = "tm_" + underscoreName;
    candidates[3] = "trackmark_" + underscoreName;

    for (i = 0; i < candidates.size(); i++) {
      if (candidates[i] != "") {
        GameObject candObj = Router.GetGameObject(candidates[i]);
        if (candObj != null) {
          return candObj;
        }
      }
    }

    return null;
  }

  void MatchTrackmarksInRoute() {
    int i;
    for (i = 0; i < stations.size(); i++) {
      stations[i].tm = null;
      stations[i].tmFound = false;

      if (stations[i].name == "") {
        continue;
      }

      GameObject obj = FindTrackmarkObject(stations[i].name);
      if (obj != null) {
        stations[i].tm = obj;
        stations[i].tmFound = true;
      }
    }
  }

  // Trainz: 0.0 = tengah hari, 0.5 = tengah malam.
  // Digeser setengah hari agar 0.0 = tengah malam.
  float GetSessionTimeFraction() {
    float t = World.GetGameTime() + 0.5f;
    if (t >= 1.0f) t = t - 1.0f;
    return t;
  }

  string FormatTwoDigits(int val) {
    string text = (string)val;
    if (val < 10) text = "0" + text;
    return text;
  }

  string GetSessionClockHHMM() {
    int totalMinutes = (int)(GetSessionTimeFraction() * 1440.0f);
    if (totalMinutes < 0) totalMinutes = 0;
    if (totalMinutes >= 1440) totalMinutes = totalMinutes % 1440;

    int hh = totalMinutes / 60;
    int mm = totalMinutes - (hh * 60);
    return FormatTwoDigits(hh) + ":" + FormatTwoDigits(mm);
  }

  void ToggleStationCheck(int idx) {
    if (idx < 0 or idx >= stations.size()) {
      return;
    }
    if (stations[idx].checked) {
      stations[idx].checked = false;
      stations[idx].autoBlocked = true;
      stations[idx].actualArrival = "--:--";
      stations[idx].actualDeparture = "--:--";
    } else {
      string nowClock = GetSessionClockHHMM();
      stations[idx].checked = true;
      stations[idx].autoBlocked = false;
      // Stasiun awal tidak punya jam kedatangan
      if (idx > 0 and !stations[idx].startedHere) stations[idx].actualArrival = nowClock;
      stations[idx].actualDeparture = nowClock;
    }
  }

  void TriggerSignalViolation() {
    if (violationCooldown <= 0.0f) {
      signalViolations++;
      violationCooldown = 5.0f;
    }
  }

  void RecordStationArrival(int idx) {
    // Stasiun sebelumnya belum diceklis = urutan terlewati
    if (idx > 0 and stations[idx - 1].tmFound and !stations[idx - 1].checked) {
      TriggerSignalViolation();
    }
    stations[idx].checked = true;
    stations[idx].actualArrival = GetSessionClockHHMM();
    stations[idx].actualDeparture = "--:--";
  }

  float GetPlayerSpeed(Train playerTrain) {
    float speed = playerTrain.GetTrainVelocity();
    if (speed < 0.0f) speed = -speed;
    return speed;
  }

  // Batas mengikuti rambu kecepatan di rute (m/s)
  float GetActiveLimit() {
    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain != null) {
      float limit = playerTrain.GetSpeedLimit();
      if (limit > 0.0f) return limit;
    }
    return maxAllowedSpeedMps;
  }

  void CheckViolations() {
    // Loop berjalan tiap 1 detik
    if (violationCooldown > 0.0f) {
      violationCooldown = violationCooldown - 1.0f;
    }

    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == null) {
      return;
    }

    if (monitorReverse and playerTrain.GetTrainVelocity() < -0.5f) {
      TriggerSignalViolation();
    }

    // Satu kali melewati batas = satu pelanggaran TASPAT.
    // Toleransi 0,3 m/s (sekitar 1 km/jam) untuk pembulatan.
    float speed = GetPlayerSpeed(playerTrain);
    float limit = GetActiveLimit();
    if (speed > limit + 0.3f) {
      if (!taspatActiveFlag) {
        taspatViolations++;
        taspatActiveFlag = true;
      }
    } else if (speed <= limit) {
      taspatActiveFlag = false;
    }
  }

  // Trainz mengirim pesan ini ke kereta saat melanggar sinyal merah
  void HandleRedSignal(Message msg) {
    if (isDriving) {
      TriggerSignalViolation();
    }
  }

  // Versi siaran dari pesan yang sama, dikirim oleh kereta
  void HandleRedSignalNotify(Message msg) {
    if (isDriving and msg.src == World.GetCurrentTrain()) {
      TriggerSignalViolation();
    }
  }

  void WatchPlayerSignals() {
    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == sniffedTrain) return;
    if (sniffedTrain != null) Sniff(sniffedTrain, "Signal", "Entered red signal", false);
    sniffedTrain = playerTrain;
    if (sniffedTrain != null) Sniff(sniffedTrain, "Signal", "Entered red signal", true);
  }

  // Baca sinyal di depan loko; merah lalu terlewati = pelanggaran
  void CheckRedSignal() {
    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == null) return;

    float velocity = playerTrain.GetTrainVelocity();
    Vehicle[] cars = playerTrain.GetVehicles();
    if (velocity < -0.5f or cars.size() == 0) {
      watchedSignal = null;
      signalInfo = "-";
      return;
    }

    Vehicle front = cars[0];
    GSTrackSearch search = front.BeginTrackSearch(front.GetDirectionRelativeToTrain());
    Signal next = null;
    float distance = 0.0f;
    MapObject mo = search.SearchNext();
    while (mo != null and search.GetDistance() <= 1000.0f) {
      Signal sig = cast<Signal>mo;
      if (sig != null and search.GetFacingRelativeToSearchDirection() == signalFacing) {
        next = sig;
        distance = search.GetDistance();
        break;
      }
      mo = search.SearchNext();
    }

    // Sinyal yang tadi dekat di depan sekarang hilang = sudah dilewati
    if (watchedSignal != null and next != watchedSignal) {
      if (watchedRed and watchedDistance <= 60.0f and velocity > 0.1f) {
        TriggerSignalViolation();
      }
      watchedSignal = null;
    }

    if (next == null) {
      signalInfo = "-";
      return;
    }

    // Di bawah 25 m aspek tidak diperbarui selagi bergerak, karena sinyal
    // jadi merah begitu roda depan melewatinya
    if (distance > 25.0f or velocity < 0.5f) {
      watchedRed = (next.GetSignalState() == Signal.RED);
    } else if (watchedSignal != next) {
      watchedRed = false;
    }
    watchedSignal = next;
    watchedDistance = distance;

    string aspect = "HIJAU/KUNING";
    if (watchedRed) aspect = "<font color='#F87171'>MERAH</font>";
    signalInfo = aspect + " " + (string)(int)distance + " m";
  }

  // Cari gerbong kereta pemain di sepanjang rel, dua arah dari trackmark,
  // sehingga trackmark yang berada di bawah rangkaian tetap terdeteksi
  bool IsNearTrain(Train playerTrain, GameObject target) {
    Trackside mark = cast<Trackside>target;
    int dir;
    if (mark != null) {
      for (dir = 0; dir < 2; dir++) {
        GSTrackSearch search = mark.BeginTrackSearch(dir == 0);
        MapObject mo = search.SearchNext();
        while (mo != null and search.GetDistance() <= triggerRadius) {
          Vehicle car = cast<Vehicle>mo;
          if (car != null and car.GetMyTrain() == playerTrain) return true;
          mo = search.SearchNext();
        }
      }
    }
    // Cadangan: cari objek dari ujung kereta
    for (dir = 0; dir < 2; dir++) {
      MapObject[] found = playerTrain.TrackSearch(dir == 0, triggerRadius);
      int j;
      for (j = 0; j < found.size(); j++) {
        if (found[j] == target) return true;
      }
    }
    return false;
  }

  void CheckPlayerTrainProximity() {
    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == null) {
      return;
    }

    bool isStopped = (GetPlayerSpeed(playerTrain) <= 0.5f);

    int i;
    for (i = 0; i < stations.size(); i++) {
      StationItem st = stations[i];
      if (st.tm == null) {
        continue;
      }

      bool isInside = IsNearTrain(playerTrain, st.tm);

      if (isInside) {
        if (firstScan and !st.checked) {
          st.startedHere = true;
        }
        // Tiba dicatat hanya bila kereta datang lalu berhenti
        if (isStopped and autoCheckOnArrival and !st.startedHere and !st.checked and !st.autoBlocked) {
          RecordStationArrival(i);
          viewIndex = -1;
        }
      } else if (st.wasInside) {
        // Meninggalkan radius = berangkat
        if (st.startedHere and autoCheckOnArrival and !st.autoBlocked) {
          st.checked = true;
        }
        if (st.checked) {
          st.actualDeparture = GetSessionClockHHMM();
        }
        st.startedHere = false;
        st.autoBlocked = false;
        viewIndex = -1;
      }

      st.wasInside = isInside;
    }
    firstScan = false;
  }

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

  int GetViewIndex() {
    if (viewIndex >= 0 and viewIndex < stations.size()) return viewIndex;
    int i;
    for (i = 0; i < stations.size(); i++) {
      if (stations[i].wasInside) return i;
    }
    for (i = 0; i < stations.size(); i++) {
      if (!stations[i].checked) return i;
    }
    return stations.size() - 1;
  }

  string Link(string cmd, string label, string color) {
    return "<a href='live://hud/" + cmd + "'><font color='" + color + "'><b>" + label + "</b></font></a>";
  }

  string CheckLink(int idx) {
    if (stations[idx].checked) return Link("check_" + (string)idx, "[v] AMAN (batal)", "#15803D");
    return Link("check_" + (string)idx, "[ &nbsp; ] CEKLIS", "#102542");
  }

  // Dua garis oranye mengerucut khas KAI (aksen-orange.png di folder aset)
  string Accent(int w, int h) {
    return "<td width='" + (string)w + "' bgcolor='#102542'><img src='aksen-orange.png' width='" + (string)w + "' height='" + (string)h + "'></td>";
  }

  string Logo(string file) {
    int w = logoWidth;
    int h = logoHeight;
    if (file == logoRight) {
      w = logoRightWidth;
      h = logoRightHeight;
    }
    return "<td width='72' align='center' valign='center' bgcolor='#FFFFFF'><img src='" + file + "' width='" + (string)w + "' height='" + (string)h + "'></td>";
  }

  string LimitText() {
    string text = "TASPAT <b>" + (string)(int)(GetActiveLimit() * 3.6f + 0.5f) + " km/jam</b>";
    if (taspatActiveFlag) text = text + " <font color='#F87171'><b>LEWAT!</b></font>";
    return text + " | Sinyal <b>" + signalInfo + "</b>";
  }

  // Mode kecil: satu stasiun, tidak menghalangi pandangan
  string BuildCompactHTML() {
    int idx = GetViewIndex();
    StationItem st = stations[idx];
    string tmTag = "";
    if (!st.tmFound) tmTag = " <font color='#B45309'>(no-TM)</font>";

    string html = "<html><body><table width='380' cellpadding='0' cellspacing='0'>";
    html = html + "<tr height='56' bgcolor='#102542'>" + Logo(logoLeft);
    html = html + "<td width='134' valign='center'><font color='#FFFFFF'><b>&nbsp;" + GetSessionClockHHMM() + " &nbsp; " + trainCode + "</b> " + hudVersion + "<br>&nbsp;" + LimitText() + "</font></td>";
    html = html + Logo(logoRight);
    html = html + "<td width='72' align='right' valign='top'>" + Link("full", "( + )", "#FFFFFF") + " " + Link("min", "( - )", "#FFFFFF") + "</td>" + Accent(30, 56) + "</tr></table>";

    html = html + "<table width='380' cellpadding='3' cellspacing='0'>";
    html = html + "<tr bgcolor='#FFFFFF'>";
    html = html + "<td width='40'>" + Link("prev", "[ &lt; ]", "#102542") + "</td>";
    html = html + "<td width='300' align='center'><font color='#0F172A'><b>" + (string)(idx + 1) + ". " + st.name + "</b></font>" + tmTag + "</td>";
    html = html + "<td width='40' align='right'>" + Link("next", "[ &gt; ]", "#102542") + "</td></tr></table>";

    html = html + "<table width='380' cellpadding='3' cellspacing='0'>";
    html = html + "<tr bgcolor='#E2E8F0'>";
    html = html + "<td width='220'><font color='#0F172A'>Tiba " + st.actualArrival + " | Brkt " + st.actualDeparture + "</font></td>";
    html = html + "<td width='160' align='right'>" + CheckLink(idx) + "</td></tr></table></body></html>";
    return html;
  }

  string SumCell(int width, string background, string color, string text) {
    return "<td width='" + (string)width + "' align='center' bgcolor='" + background + "'><font color='" + color + "'>" + text + "</font></td>";
  }

  // Mode penuh: semua stasiun
  string BuildFullHTML() {
    string open = "<table width='620' cellpadding='4' cellspacing='0'>";
    string html = "<html><body><table width='620' cellpadding='0' cellspacing='0'>";
    html = html + "<tr height='56' bgcolor='#102542'>" + Logo(logoLeft);
    html = html + "<td width='368' valign='center'><font color='#FFFFFF'><b>&nbsp;Dinas " + trainName + " (" + trainCode + ") " + hudVersion + "</b><br>&nbsp;" + relation + " | " + GetSessionClockHHMM() + " | " + LimitText() + "</font></td>";
    html = html + Logo(logoRight);
    html = html + "<td width='72' align='right' valign='top'>" + Link("compact", "( = )", "#FFFFFF") + " " + Link("min", "( - )", "#FFFFFF") + "</td>" + Accent(36, 56) + "</tr></table>";

    html = html + "<table width='620' bgcolor='#64748B' cellpadding='4' cellspacing='2'><tr>";
    html = html + "<td width='30' bgcolor='#E2E8F0'><font color='#0F172A'><b>No</b></font></td>";
    html = html + "<td width='240' bgcolor='#E2E8F0'><font color='#0F172A'><b>Stasiun</b></font></td>";
    html = html + "<td width='80' bgcolor='#E2E8F0'><font color='#0F172A'><b>Tiba</b></font></td>";
    html = html + "<td width='90' bgcolor='#E2E8F0'><font color='#0F172A'><b>Berangkat</b></font></td>";
    html = html + "<td width='180' bgcolor='#E2E8F0'><font color='#0F172A'><b>Keterangan</b></font></td></tr>";

    int i;
    for (i = 0; i < stations.size(); i++) {
      StationItem st = stations[i];
      string tmTag = "";
      if (!st.tmFound) tmTag = " <font color='#B45309'>(no-TM)</font>";
      html = html + "<tr height='34' bgcolor='#FFFFFF'>";
      html = html + "<td width='30' bgcolor='#FFFFFF'><font color='#0F172A'>" + (string)(i + 1) + "</font></td>";
      html = html + "<td width='240' bgcolor='#FFFFFF'><font color='#0F172A'><b>" + st.name + "</b></font>" + tmTag + "</td>";
      html = html + "<td width='80' bgcolor='#FFFFFF'><font color='#334155'>" + st.actualArrival + "</font></td>";
      html = html + "<td width='90' bgcolor='#FFFFFF'><font color='#334155'>" + st.actualDeparture + "</font></td>";
      html = html + "<td width='180' bgcolor='#FFFFFF'>" + CheckLink(i) + "</td></tr>";
    }
    html = html + "</table>";

    // Rekap: jumlah stasiun di kiri, tabel pelanggaran di kanan
    // Judul rekap dalam tabel sendiri, tanpa padding, agar aksen penuh
    html = html + "<table width='620' cellpadding='0' cellspacing='0'><tr height='32' bgcolor='#102542'>";
    html = html + "<td width='170'><font color='#FFFFFF'><b>&nbsp;STASIUN</b></font></td>" + Accent(30, 32);
    html = html + "<td width='390'><font color='#FFFFFF'><b>&nbsp;PELANGGARAN DINAS</b></font></td>" + Accent(30, 32) + "</tr></table>";

    html = html + "<table width='620' bgcolor='#64748B' cellpadding='4' cellspacing='2'>";
    html = html + "<tr>" + SumCell(200, "#E2E8F0", "#0F172A", "<b>Terceklis</b>");
    html = html + SumCell(210, "#E2E8F0", "#0F172A", "<b>TASPAT</b>");
    html = html + SumCell(210, "#E2E8F0", "#0F172A", "<b>Sinyal</b>") + "</tr>";
    html = html + "<tr>" + SumCell(200, "#FFFFFF", "#0F172A", (string)CountCheckedStations() + "/" + (string)stations.size());
    html = html + SumCell(210, "#FFFFFF", "#B91C1C", (string)taspatViolations);
    html = html + SumCell(210, "#FFFFFF", "#B91C1C", (string)signalViolations) + "</tr></table>";

    if (CountCheckedStations() >= stations.size()) html = html + "<b><font color='#FFFFFF'>Dinas selesai.</font></b>";
    html = html + "</body></html>";
    return html;
  }

  // Diminimize: hanya tombol kecil untuk membuka lagi
  string BuildMiniHTML() {
    string html = "<html><body><table width='110' cellpadding='3' cellspacing='0'><tr bgcolor='#102542'>";
    html = html + Logo(logoLeft);
    html = html + "<td width='55' align='center' valign='center'>" + Link("open", "( + )", "#FFFFFF") + "</td>";
    html = html + "</tr></table></body></html>";
    return html;
  }

  // Muat ulang hanya bila isi berubah, agar sentuhan tombol tidak hilang
  void UpdateHudView() {
    if (hudBrowser == null or stations.size() == 0) return;
    string html;
    if (viewMode == 0) html = BuildMiniHTML();
    else if (viewMode == 1) html = BuildCompactHTML();
    else html = BuildFullHTML();
    if (html != lastHtml) {
      lastHtml = html;
      hudBrowser.LoadHTMLString(GetAsset(), html);
    }
  }

  // Teks berjalan: biru tua di atas putih agar kontras
  void UpdateTicker() {
    if (tickerBrowser == null) return;
    int shown = 40;
    if (viewMode == 2) shown = 66;
    if (tickerPos >= tickerText.size()) tickerPos = 0;
    string loopText = tickerText + tickerText;
    tickerBrowser.SetTrainzText("ticker", loopText[tickerPos, tickerPos + shown]);
  }

  // Ditempel di bawah HUD; disembunyikan saat HUD diminimize
  void PlaceTicker(int top, int width) {
    if (viewMode == 0) {
      tickerBrowser = null;
      return;
    }
    if (tickerBrowser == null) {
      tickerBrowser = Constructors.NewBrowser();
      tickerBrowser.SetCloseEnabled(false);
      tickerBrowser.SetWindowStyle(Browser.STYLE_NO_FRAME);
    }
    tickerBrowser.SetWindowRect(hudLeft, top, hudLeft + width, top + 32);

    string html = "<html><body><table width='" + (string)(width - 20) + "' cellpadding='3' cellspacing='0'><tr bgcolor='#FFFFFF'>";
    html = html + "<td width='24' bgcolor='#F26522'><font color='#FFFFFF'><b>//</b></font></td>";
    html = html + "<td><font color='#102542'><b><trainz-text id='ticker' text=' '></trainz-text></b></font></td></tr></table></body></html>";
    tickerBrowser.LoadHTMLString(GetAsset(), html);
    UpdateTicker();
  }

  void ResizeHud() {
    if (hudBrowser == null) return;
    int width = 130;
    int height = 50;
    if (viewMode == 1) {
      width = 400;
      height = 150;
    } else if (viewMode == 2) {
      width = 640;
      height = 235 + stations.size() * 36;
      int maxHeight = Interface.GetDisplayHeight() - hudTop - 60;
      if (height > maxHeight) height = maxHeight;
    }
    hudBrowser.SetWindowRect(hudLeft, hudTop, hudLeft + width, hudTop + height);
    PlaceTicker(hudTop + height + 2, width);
  }

  void HandleBrowserURL(Message msg) {
    string url = msg.minor;
    if (url == "live://hud/min") {
      viewMode = 0;
      ResizeHud();
    } else if (url == "live://hud/open") {
      viewMode = openMode;
      ResizeHud();
    } else if (url == "live://hud/compact" or url == "live://hud/full") {
      openMode = 1;
      if (url == "live://hud/full") openMode = 2;
      viewMode = openMode;
      ResizeHud();
    } else if (url == "live://hud/prev") {
      viewIndex = GetViewIndex() - 1;
      if (viewIndex < 0) viewIndex = stations.size() - 1;
    } else if (url == "live://hud/next") {
      viewIndex = (GetViewIndex() + 1) % stations.size();
    } else if (StartsWith(url, "live://hud/check_")) {
      int idx = Str.ToInt(url[17, url.size()]);
      ToggleStationCheck(idx);
      viewIndex = idx;   // tetap tampil agar bisa langsung dibatalkan
    } else {
      return;
    }
    lastHtml = "";
    UpdateHudView();
  }

  // Jam/HUD dan deteksi dipisah: bila deteksi error, jam tetap jalan
  thread void ClockLoop(int myId) {
    while (isDriving and myId == loopId) {
      UpdateHudView();
      Sleep(0.5f);
    }
  }

  thread void TickerLoop(int myId) {
    while (isDriving and myId == loopId) {
      tickerPos++;
      UpdateTicker();
      Sleep(0.25f);
    }
  }

  thread void DetectLoop(int myId) {
    Sleep(1.0f);
    while (isDriving and myId == loopId) {
      if (needRematch) {
        needRematch = false;
        MatchTrackmarksInRoute();
      }
      WatchPlayerSignals();
      CheckViolations();
      CheckRedSignal();
      CheckPlayerTrainProximity();
      Sleep(1.0f);
    }
  }

  public void Pause(bool paused) {
    inherited(paused);
    if (!paused and !isDriving) {
      isDriving = true;

      if (!handlerAdded) {
        AddHandler(me, "Browser-URL", "", "HandleBrowserURL");
        AddHandler(me, "Signal", "Entered red signal", "HandleRedSignal");
        AddHandler(me, "Signal", "Entered red signal notify", "HandleRedSignalNotify");
        handlerAdded = true;
      }
      if (hudBrowser == null) {
        hudBrowser = Constructors.NewBrowser();
        hudBrowser.SetCloseEnabled(false);
        ResizeHud();
      }

      lastHtml = "";
      loopId++;
      ClockLoop(loopId);
      TickerLoop(loopId);
      MatchTrackmarksInRoute();
      DetectLoop(loopId);
    } else if (paused and isDriving) {
      isDriving = false;
    }
  }
};