// =====================================================================
// Dinas_kai.gs - HUD Dinas Kereta Universal (Tema Putih + Biru Gelap KAI)
// =====================================================================

include "ScenarioBehavior.gs"
include "World.gs"
include "MapObject.gs"
include "Train.gs"
include "Signal.gs"
include "Browser.gs"
include "Soup.gs"

class StationItem {
  public string name = "";
  public string schedArrival = "00:00";
  public string schedDeparture = "00:00";
  public string actualArrival = "--:--";
  public string actualDeparture = "--:--";
  public bool checked = false;
  public bool wasInside = false;
  public bool tmFound = false;
  public GameObject tm = null;
};

class DinasKaiRule isclass ScenarioBehavior {
  string trainCode = "KA 123";
  string trainName = "Dinas KA";
  string relation = "Gambir - Manggarai";

  bool minimized = false;
  bool autoCheckOnArrival = true;
  float triggerRadius = 100.0f;

  float maxAllowedSpeedMps = 25.0f;
  bool taspatActiveFlag = false;
  bool signalActiveFlag = false;
  int taspatViolations = 0;
  int signalViolations = 0;
  float violationCooldown = 0.0f;

  int expectedIndex = 0;
  string validationMsg = "";
  StationItem[] stations = new StationItem[0];

  Browser hudBrowser = null;
  bool isDriving = false;

  string[] codePresets = new string[4];
  string[] namePresets = new string[4];
  string[] relationPresets = new string[4];
  string[] timePresets = new string[8];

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

    timePresets[0] = "06:00";
    timePresets[1] = "07:30";
    timePresets[2] = "08:00";
    timePresets[3] = "08:15";
    timePresets[4] = "08:30";
    timePresets[5] = "09:45";
    timePresets[6] = "11:00";
    timePresets[7] = "12:30";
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

  void AddStation(string stName, string stArr, string stDep) {
    StationItem item = new StationItem();
    item.name = stName;
    if (stArr == "") {
      item.schedArrival = "00:00";
    } else {
      item.schedArrival = stArr;
    }

    if (stDep == "") {
      item.schedDeparture = "00:00";
    } else {
      item.schedDeparture = stDep;
    }

    item.actualArrival = "--:--";
    item.actualDeparture = "--:--";
    item.checked = false;
    item.wasInside = false;
    item.tmFound = false;
    item.tm = null;
    stations[stations.size()] = item;
  }

  public void Init(Asset asset) {
    inherited(asset);
    InitPresets();
    triggerRadius = 100.0f;
    if (stations.size() == 0) {
      AddStation("Gambir", "08:00", "08:15");
      AddStation("Manggarai", "08:30", "08:35");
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
    if (expectedIndex >= stations.size()) {
      expectedIndex = stations.size() - 1;
    }
    if (expectedIndex < 0) {
      expectedIndex = 0;
    }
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

  public Soup GetProperties(void) {
    Soup soup = inherited();
    soup.SetNamedTag("train_code", trainCode);
    soup.SetNamedTag("train_name", trainName);
    soup.SetNamedTag("relation", relation);
    soup.SetNamedTag("trigger_radius", 100.0f);

    int autoCheckFlag = 0;
    if (autoCheckOnArrival) {
      autoCheckFlag = 1;
    }
    soup.SetNamedTag("auto_check", autoCheckFlag);

    soup.SetNamedTag("max_speed_mps", maxAllowedSpeedMps);
    soup.SetNamedTag("station_count", stations.size());

    int i;
    for (i = 0; i < stations.size(); i++) {
      string idx = (string)i;
      soup.SetNamedTag("st_name_" + idx, stations[i].name);
      soup.SetNamedTag("st_arr_" + idx, stations[i].schedArrival);
      soup.SetNamedTag("st_dep_" + idx, stations[i].schedDeparture);
    }
    return soup;
  }

  public void SetProperties(Soup soup) {
    inherited(soup);
    InitPresets();
    triggerRadius = 100.0f;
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
    maxAllowedSpeedMps = soup.GetNamedTagAsFloat("max_speed_mps", 25.0f);

    int count = soup.GetNamedTagAsInt("station_count", 0);
    if (count > 0) {
      stations = new StationItem[0];
      int i;
      for (i = 0; i < count; i++) {
        string idx = (string)i;
        string n = soup.GetNamedTag("st_name_" + idx);
        string a = soup.GetNamedTag("st_arr_" + idx);
        string d = soup.GetNamedTag("st_dep_" + idx);
        AddStation(n, a, d);
      }
    }
    expectedIndex = 0;
    RefreshValidation();
  }

  public string GetDescriptionHTML(void) {
    string autoText = "OFF";
    if (autoCheckOnArrival) {
      autoText = "ON";
    }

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

    html = html + "<small>Status: <b>" + GetSessionStatusText() + "</b> | TASPAT: <b>" + (string)taspatViolations + "</b> | Sinyal: <b>" + (string)signalViolations + "</b></small><br>";
    html = html + "<a href='live://property/toggle_auto'>[Auto-Ceklis: " + autoText + "]</a> ";
    html = html + "<a href='live://property/add_station'>[+ Tambah Stasiun]</a><br><br>";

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
      html = html + "<td>" + (string)(i + 1) + ". " + displayName + " | Datang: <b>" + stations[i].schedArrival + "</b> | Berangkat: <b>" + stations[i].schedDeparture + "</b></td>";
      html = html + "<td align='right'>";
      html = html + "<a href='live://property/name_st_" + idx + "'>[Nama]</a> ";
      html = html + "<a href='live://property/arr_st_" + idx + "'>[Tiba]</a> ";
      html = html + "<a href='live://property/dep_st_" + idx + "'>[Brkt]</a> ";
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
        StartsWith(p_propertyID, "name_st_") or
        StartsWith(p_propertyID, "arr_st_") or
        StartsWith(p_propertyID, "dep_st_")) {
      return "string";
    }
    if (p_propertyID == "cycle_code" or
        p_propertyID == "cycle_name" or
        p_propertyID == "cycle_rel" or
        p_propertyID == "toggle_auto" or
        p_propertyID == "add_station" or
        StartsWith(p_propertyID, "del_st_")) {
      return "link";
    }
    return inherited(p_propertyID);
  }

  public string GetPropertyName(string p_propertyID) {
    if (p_propertyID == "input_code") return "Kode KA";
    if (p_propertyID == "input_name") return "Nama KA";
    if (p_propertyID == "input_rel") return "Relasi KA (Asal - Tujuan)";
    if (StartsWith(p_propertyID, "name_st_")) return "Nama Stasiun";
    if (StartsWith(p_propertyID, "arr_st_")) return "Jadwal Kedatangan (HH:MM)";
    if (StartsWith(p_propertyID, "dep_st_")) return "Jadwal Keberangkatan (HH:MM)";
    return inherited(p_propertyID);
  }

  public void SetPropertyValue(string p_propertyID, string p_value) {
    if (p_propertyID == "input_code") {
      if (p_value != "") trainCode = p_value;
    } else if (p_propertyID == "input_name") {
      if (p_value != "") trainName = p_value;
    } else if (p_propertyID == "input_rel") {
      if (p_value != "") relation = p_value;
    } else if (StartsWith(p_propertyID, "name_st_")) {
      int idx = Str.ToInt(p_propertyID[8, p_propertyID.size()]);
      if (idx >= 0 and idx < stations.size()) {
        stations[idx].name = p_value;
      }
    } else if (StartsWith(p_propertyID, "arr_st_")) {
      int idx = Str.ToInt(p_propertyID[7, p_propertyID.size()]);
      if (idx >= 0 and idx < stations.size() and p_value != "") {
        stations[idx].schedArrival = p_value;
      }
    } else if (StartsWith(p_propertyID, "dep_st_")) {
      int idx = Str.ToInt(p_propertyID[7, p_propertyID.size()]);
      if (idx >= 0 and idx < stations.size() and p_value != "") {
        stations[idx].schedDeparture = p_value;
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
    } else if (p_propertyID == "add_station") {
      AddStation("", "00:00", "00:00");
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
      stations[i].wasInside = false;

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

  float GetSessionTimeFraction() {
    float rawTime = World.GetGameTime();
    if (rawTime < 0.0f) {
      rawTime = 0.0f;
    }

    float dayFraction = 0.0f;
    if (rawTime <= 1.0f) {
      dayFraction = rawTime;
    } else if (rawTime <= 24.0f) {
      dayFraction = rawTime / 24.0f;
    } else {
      float daySeconds = 86400.0f;
      float remSec = rawTime - ((float)((int)(rawTime / daySeconds)) * daySeconds);
      dayFraction = remSec / daySeconds;
    }

    dayFraction = dayFraction - (float)((int)dayFraction);
    if (dayFraction < 0.0f) {
      dayFraction = dayFraction + 1.0f;
    }
    if (dayFraction >= 1.0f) {
      dayFraction = dayFraction - 1.0f;
    }
    return dayFraction;
  }

  string DigitToStr(int d) {
    if (d == 0) return "0";
    if (d == 1) return "1";
    if (d == 2) return "2";
    if (d == 3) return "3";
    if (d == 4) return "4";
    if (d == 5) return "5";
    if (d == 6) return "6";
    if (d == 7) return "7";
    if (d == 8) return "8";
    return "9";
  }

  string FormatTwoDigits(int val) {
    if (val < 0) val = 0;
    if (val > 99) val = val % 100;
    int tens = val / 10;
    int ones = val - (tens * 10);
    return DigitToStr(tens) + DigitToStr(ones);
  }

  string GetSessionClockHHMM() {
    float frac = GetSessionTimeFraction();
    int totalMinutes = (int)(frac * 1440.0f);
    if (totalMinutes < 0) totalMinutes = 0;
    if (totalMinutes >= 1440) totalMinutes = totalMinutes % 1440;

    int hh = totalMinutes / 60;
    int mm = totalMinutes - (hh * 60);
    return FormatTwoDigits(hh) + ":" + FormatTwoDigits(mm);
  }

  void SyncExpectedIndex() {
    if (stations.size() == 0) {
      expectedIndex = 0;
      return;
    }
    int i;
    for (i = 0; i < stations.size(); i++) {
      if (!stations[i].checked) {
        expectedIndex = i;
        return;
      }
    }
    expectedIndex = stations.size() - 1;
  }

  void ToggleStationCheck(int idx) {
    if (idx < 0 or idx >= stations.size()) {
      return;
    }
    if (stations[idx].checked) {
      stations[idx].checked = false;
      stations[idx].actualArrival = "--:--";
      stations[idx].actualDeparture = "--:--";
    } else {
      string nowClock = GetSessionClockHHMM();
      stations[idx].checked = true;
      stations[idx].actualArrival = nowClock;
      stations[idx].actualDeparture = nowClock;
    }
    SyncExpectedIndex();
  }

  void RecordStationArrival(int idx) {
    if (idx < 0 or idx >= stations.size()) {
      return;
    }
    string nowClock = GetSessionClockHHMM();
    if (!stations[idx].checked) {
      stations[idx].checked = true;
      stations[idx].actualArrival = nowClock;
      stations[idx].actualDeparture = nowClock;
      SyncExpectedIndex();
    }
  }

  void RecordStationDeparture(int idx) {
    if (idx < 0 or idx >= stations.size()) {
      return;
    }
    if (stations[idx].checked) {
      stations[idx].actualDeparture = GetSessionClockHHMM();
    }
  }

  void TriggerSignalViolation() {
    if (violationCooldown <= 0.0f) {
      signalViolations++;
      signalActiveFlag = true;
      violationCooldown = 5.0f;
    }
  }

  void CheckViolations() {
    if (violationCooldown > 0.0f) {
      violationCooldown = violationCooldown - 1.0f;
      if (violationCooldown < 0.0f) {
        violationCooldown = 0.0f;
      }
    }

    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == null) {
      return;
    }

    float signedVel = playerTrain.GetVelocity();

    if (signedVel < -0.5f) {
      TriggerSignalViolation();
    }

    float speed = signedVel;
    if (signedVel < 0.0f) {
      speed = -signedVel;
    }

    if (speed > maxAllowedSpeedMps and violationCooldown <= 0.0f) {
      taspatViolations++;
      taspatActiveFlag = true;
      violationCooldown = 5.0f;
    }
  }

  float GetDistanceBetweenObjects(GameObject a, GameObject b) {
    if (a == null or b == null) {
      return -1.0f;
    }
    return 0.0f;
  }

  void CheckPlayerTrainProximity() {
    Train playerTrain = World.GetCurrentTrain();
    if (playerTrain == null) {
      return;
    }

    GameObject trainObj = cast<GameObject>playerTrain;
    int i;
    for (i = 0; i < stations.size(); i++) {
      StationItem st = stations[i];
      if (st.tm == null) {
        continue;
      }

      float dist = GetDistanceBetweenObjects(trainObj, st.tm);
      bool isInside = (dist >= 0.0f and dist <= triggerRadius);

      if (isInside and !st.wasInside) {
        if (i < expectedIndex) {
          TriggerSignalViolation();
        } else if (i == expectedIndex and autoCheckOnArrival) {
          RecordStationArrival(i);
        }
      } else if (!isInside and st.wasInside and st.checked) {
        RecordStationDeparture(i);
      }

      st.wasInside = isInside;
    }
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

  string BuildHudHTML() {
    int checkedCount = CountCheckedStations();
    bool finishedAll = (stations.size() > 0 and checkedCount >= stations.size());
    bool hasAnyViolation = (taspatViolations > 0 or signalViolations > 0);

    string minSymbol = "[-]";
    if (minimized) {
      minSymbol = "[+]";
    }

    string html = "<html><body>";
    html = html + "<table width='100%' bgcolor='#FFFFFF' cellpadding='5' cellspacing='0'>";

    html = html + "<tr bgcolor='#102542'>";
    html = html + "<td width='92' align='center' valign='middle'><img src='Logo_PT_KAI_2020.tga' width='84' height='36'></td>";
    html = html + "<td><font color='#FFFFFF'><b>Dinas " + trainName + " (" + trainCode + ")</b></font><br>";
    html = html + "<font color='#CBD5E1'><small>Relasi: " + relation + "</small></font></td>";
    html = html + "<td width='92' align='center' valign='middle'><img src='Logo_KAI_Services.tga' width='84' height='36'></td>";
    html = html + "<td width='125' align='right' valign='middle'><font color='#FFFFFF'><small><b>pukul: " + GetSessionClockHHMM() + "</b></small> ";
    html = html + "<a href='live://hud/toggle_min'><font color='#FFFFFF'><b>" + minSymbol + "</b></font></a></font></td>";
    html = html + "</tr>";

    if (!minimized) {
      html = html + "<tr bgcolor='#E2E8F0'>";
      html = html + "<td><font color='#0F172A'><b>No</b></font></td>";
      html = html + "<td><font color='#0F172A'><b>Nama stasiun pemberhentian</b></font></td>";
      html = html + "<td><font color='#0F172A'><b>Keberangkatan</b></font></td>";
      html = html + "<td><font color='#0F172A'><b>Kedatangan</b></font></td>";
      html = html + "<td><font color='#0F172A'><b>Keterangan</b></font></td>";
      html = html + "</tr>";

      int i;
      for (i = 0; i < stations.size(); i++) {
        StationItem st = stations[i];
        string tmTag = " <font color='#B45309'><small>(no-TM)</small></font>";
        if (st.tmFound) {
          tmTag = "";
        }

        string ketText = "";
        if (st.checked) {
          ketText = "<a href='live://hud/check_" + (string)i + "'><font color='#15803D'><b>[v] Aman</b></font></a>";
        } else if (hasAnyViolation) {
          ketText = "<a href='live://hud/check_" + (string)i + "'><font color='#B91C1C'><b>[x] Pelanggaran</b></font></a>";
        } else {
          ketText = "<a href='live://hud/check_" + (string)i + "'><font color='#102542'><b>[ ] Ceklis</b></font></a>";
        }

        html = html + "<tr bgcolor='#FFFFFF'>";
        html = html + "<td><font color='#0F172A'>" + (string)(i + 1) + "</font></td>";
        html = html + "<td><font color='#0F172A'><b>" + st.name + "</b></font>" + tmTag + "</td>";
        html = html + "<td><font color='#334155'>" + st.actualDeparture + " <small>(" + st.schedDeparture + ")</small></font></td>";
        html = html + "<td><font color='#334155'>" + st.actualArrival + " <small>(" + st.schedArrival + ")</small></font></td>";
        html = html + "<td>" + ketText + "</td>";
        html = html + "</tr>";
      }
    }

    html = html + "<tr bgcolor='#102542'>";
    html = html + "<td colspan='5'><font color='#FFFFFF'><small>";
    html = html + "Total Stasiun: <b>" + (string)checkedCount + "/" + (string)stations.size() + "</b>";
    html = html + " | Pelanggaran TASPAT: <b>" + (string)taspatViolations + "</b>";
    html = html + " | Pelanggaran Sinyal: <b>" + (string)signalViolations + "</b>";
    if (finishedAll) {
      html = html + "<br><b>Dinas selesai, selamat beristirahat saat sudah mencapai stasiun akhir.</b>";
    }
    html = html + "</small></font></td>";
    html = html + "</tr>";

    html = html + "</table></body></html>";
    return html;
  }

  void UpdateHudView() {
    if (hudBrowser != null) {
      hudBrowser.LoadHTMLString(GetAsset(), BuildHudHTML());
    }
  }

  void HandleBrowserURL(Message msg) {
    string url = msg.minor;
    if (url == "live://hud/toggle_min") {
      minimized = !minimized;
      UpdateHudView();
    } else if (StartsWith(url, "live://hud/check_")) {
      string idxStr = url[17, url.size()];
      int idx = Str.ToInt(idxStr);
      ToggleStationCheck(idx);
      UpdateHudView();
    }
  }

  thread void DriveLoop() {
    while (isDriving) {
      CheckViolations();
      CheckPlayerTrainProximity();
      UpdateHudView();
      Sleep(1.0f);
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
        hudBrowser.SetWindowRect(16, 16, 780, 440);
        AddHandler(me, "Browser-URL", "", "HandleBrowserURL");
      }

      UpdateHudView();
      DriveLoop();
    } else if (paused and isDriving) {
      isDriving = false;
    }
  }
};
