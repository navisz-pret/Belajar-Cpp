#include <iostream>
#include <memory>

// Class untuk kapal musuh di dunia game
class KapalMusuh {
private:
    std::string nama;
public:
    KapalMusuh(std::string n) : nama(n) {
        std::cout << "[DUNIA GAME] Kapal " << nama << " muncul di lautan!\n";
    }
    
    ~KapalMusuh() {
        std::cout << "[DUNIA GAME] Kapal " << nama << " telah tenggelam dan dibersihkan dari memori.\n";
    }

    void infoPosisi() const {
        std::cout << "-> Posisi " << nama << " terdeteksi di koordinat (60°N, 24°E)\n";
    }
};

// Class untuk Sistem Radar Pemain
class SistemRadar {
public:
    // Radar mengawasi kapal menggunakan weak_ptr (tidak ikut memiliki/menahan objek)
    void scanTarget(std::weak_ptr<KapalMusuh> targetPengamatan) {
        std::cout << "\n[RADAR] Pemain membuka layar radar...\n";
        
        // Mengubah weak_ptr menjadi shared_ptr sementara menggunakan .lock()
        if (auto targetAktif = targetPengamatan.lock()) {
            std::cout << "[RADAR] Sinyal terkunci! ";
            targetAktif->infoPosisi();
        } else {
            std::cout << "[RADAR] Tidak ada sinyal. Target sudah hancur atau hilang.\n";
        }
    }
};

int main() {
    SistemRadar radarPemain;

    // 1. Kapal musuh dibuat di dunia game menggunakan shared_ptr (Pemilik utama)
    {
        std::shared_ptr<KapalMusuh> kapalJerman = std::make_shared<KapalMusuh>("SMS Emden");

        // 2. Pemain membuka radar, radar mengawasi kapalJerman lewat weak_ptr
        radarPemain.scanTarget(kapalJerman);

        std::cout << "\n[INFO] Jumlah pemilik utama (use_count): " << kapalJerman.use_count() << "\n";
        
    } // <- Di sini blok scope selesai, 'kapalJerman' keluar dari area permainan utama dan dihancurkan.

    // 3. Pemain mencoba membuka radar lagi setelah kapal hancur/keluar area
    // Kita buat pointer kosong atau simulasi target yang sudah tidak ada
    std::weak_ptr<KapalMusuh> targetKosong;
    radarPemain.scanTarget(targetKosong);

    return 0;
}