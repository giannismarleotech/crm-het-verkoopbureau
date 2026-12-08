import SwiftUI
import WebKit
import LiveCommunicationKit
import Combine

private let crmURL = URL(string: "https://crm-het-verkoopbureau.giannismarleotech.workers.dev/")!
private let teal = Color(red: 0.047, green: 0.25, blue: 0.26)
private let gold = Color(red: 0.80, green: 0.57, blue: 0.12)

struct PhoneJob: Decodable, Identifiable {
    let id: String
    let clientId: String
    let data: Details
    struct Details: Decodable {
        let phone: String
        let name: String
        let company: String
        let workspace: String
        let state: String
        let startedAt: String?
        let deviceId: String?
    }
}
struct PhoneQueue: Decodable { let requests: [PhoneJob] }
struct Claim: Decodable { let request: PhoneJob; let alreadyStarted: Bool }

@MainActor
final class PhoneModel: NSObject, ObservableObject, WKNavigationDelegate {
    let web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    @Published var jobs: [PhoneJob] = []
    @Published var message = "Meld je aan met je bestaande CRM-account."
    @Published var busy = false
    @Published var showQueue = false
    @Published var dialNumber = ""
    private let deviceID: String
    private var timer: Timer?
    override init() {
        let defaults = UserDefaults.standard
        let identifier = defaults.string(forKey: "hvb.device") ?? UUID().uuidString
        defaults.set(identifier, forKey: "hvb.device")
        deviceID = identifier
        super.init()
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: crmURL))
        timer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard UIApplication.shared.applicationState == .active else { return }
                await self?.refresh()
            }
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if url.scheme == "https", url.host == crmURL.host, url.port == nil {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, ["https", "mailto"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url)
            }
        }
    }
    // Fetch runs inside the first-party webview: its HttpOnly login cookie never leaves WebKit.
    // Origin and redirect checks prevent forwarding credentials to a different website.
    private func api<T: Decodable>(_ body: [String: Any]? = nil) async throws -> T {
        guard web.url?.scheme == "https", web.url?.host == crmURL.host else { throw error("Open eerst de CRM.") }
        let value = try await web.callAsyncJavaScript("""
            const response = await fetch('/api/iphone', {
              method: payload === null ? 'GET' : 'POST', credentials: 'same-origin', redirect: 'error',
              headers: {'Content-Type': 'application/json'},
              body: payload === null ? undefined : JSON.stringify(payload)
            });
            if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Error('Meld je opnieuw aan in de CRM.');
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Koppeling niet bereikbaar.');
            return JSON.stringify(data);
            """, arguments: ["payload": body as Any? ?? NSNull()], in: nil, contentWorld: .page)
        guard let text = value as? String, let data = text.data(using: .utf8) else { throw error("Onverwacht antwoord van de CRM.") }
        return try JSONDecoder().decode(T.self, from: data)
    }
    private func error(_ text: String) -> NSError { NSError(domain: "HVBPhone", code: 1, userInfo: [NSLocalizedDescriptionKey: text]) }
    func refresh() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let queue: PhoneQueue = try await api()
            jobs = queue.requests
            let started = jobs.filter { $0.data.state == "started" && $0.data.deviceId == deviceID }
            if !started.isEmpty { try await sync(started) }
            let updated: PhoneQueue = try await api()
            jobs = updated.requests
            message = jobs.isEmpty ? "Bijgewerkt. Zet een oproep klaar via Bellen in de CRM." : "\(jobs.count) oproep(en). Tik op Oproepen om verder te gaan."
        } catch { message = error.localizedDescription }
    }
    func dial(_ job: PhoneJob) async {
        guard !busy, job.data.state == "pending" else { return }
        busy = true
        defer { busy = false }
        do {
            // Fail before claiming/dialing if the Apple default-dialer history access is unavailable.
            _ = try await ConversationHistoryManager.sharedInstance.recentConversations(matching: #Predicate { _ in true })
            let claim: Claim = try await api(["action": "claim", "id": job.id, "deviceId": deviceID])
            guard !claim.alreadyStarted else { throw error("Deze opdracht is al gestart. Synchroniseer de oproep; bel niet opnieuw.") }
            jobs = jobs.map { $0.id == job.id ? claim.request : $0 }
            let handle = Handle(type: .phoneNumber, value: claim.request.data.phone)
            try await TelephonyConversationManager.sharedInstance.startCellularConversation(StartCellularConversationAction(handle, cellularService: nil))
            message = "Keer na het gesprek terug naar HVB Bellen voor synchronisatie."
            showQueue = false
        } catch { message = "Bellen niet voltooid: \(error.localizedDescription). Controleer iOS 26, EU-beschikbaarheid en je standaardbelapp." }
    }
    func dialOtherNumber() async {
        let number = dialNumber.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !busy, !number.isEmpty, number.allSatisfy({ "+0123456789 ()-".contains($0) }) else { return }
        busy = true
        defer { busy = false }
        do {
            try await TelephonyConversationManager.sharedInstance.startCellularConversation(
                StartCellularConversationAction(Handle(type: .phoneNumber, value: normalise(number)), cellularService: nil))
            message = "Los nummer gebeld. Dit wordt niet naar de CRM gesynchroniseerd."
        } catch { message = error.localizedDescription }
    }
    private func normalise(_ value: String) -> String {
        var number = value.filter { "+0123456789".contains($0) }
        if number.hasPrefix("00") { number = "+" + number.dropFirst(2) }
        return number
    }
    private func date(_ value: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }
    private func sync(_ started: [PhoneJob]) async throws {
        let history = try await ConversationHistoryManager.sharedInstance.recentConversations(matching: #Predicate { _ in true })
        for job in started {
            guard let raw = job.data.startedAt, let start = date(raw) else { continue }
            let matches = history.filter { entry in
                entry.direction == .outgoing && entry.date >= start.addingTimeInterval(-10) && entry.date <= start.addingTimeInterval(120)
                && entry.handles.count == 1 && entry.handles.contains { normalise($0.value) == job.data.phone }
            }
            // Never guess if multiple calls to the same number fit the time window.
            guard matches.count == 1, let call = matches.first else { continue }
            let status: String
            switch call.status {
            case .connected: status = "connected"
            case .cancelled: status = "cancelled"
            case .missed: status = "missed"
            case .answeredElsewhere: status = "answeredElsewhere"
            case .unknown: status = "unknown"
            @unknown default: status = "unknown"
            }
            struct Synced: Decodable { let call: SyncedCall; struct SyncedCall: Decodable { let id: String } }
            let _: Synced = try await api(["action": "sync", "id": job.id, "deviceId": deviceID,
                "eventId": call.id.uuidString, "phone": job.data.phone,
                "date": ISO8601DateFormatter().string(from: call.date),
                "duration": Int(call.duration.rounded()), "status": status])
        }
        // Unrelated personal calls never leave this device.
    }
}

struct CRMView: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

@main
struct HVBPhoneApp: App {
    @StateObject private var model = PhoneModel()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 0) {
                HStack {
                    VStack(alignment: .leading) {
                        Text("HET VERKOOPBUREAU").font(.caption).tracking(2)
                        Text("Bellen").font(.title2).bold()
                    }
                    Spacer()
                    Button { model.showQueue = true; Task { await model.refresh() } } label: {
                        Label("Oproepen", systemImage: "phone.fill")
                    }.buttonStyle(.borderedProminent).tint(gold).foregroundStyle(.black)
                }.padding().background(teal).foregroundStyle(.white)
                CRMView(web: model.web)
                HStack {
                    Text(model.message).font(.caption).fixedSize(horizontal: false, vertical: true)
                    Spacer()
                    Button { Task { await model.refresh() } } label: { Image(systemName: "arrow.clockwise") }
                        .disabled(model.busy).accessibilityLabel("Oproepen synchroniseren")
                }.padding(12).background(Color(.secondarySystemBackground))
            }
            .sheet(isPresented: $model.showQueue) {
                NavigationStack {
                    List {
                        Section("Eenmalig instellen") {
                            Text("iOS 26 of nieuwer, in de EU. Kies HVB Bellen in Instellingen → Apps → Standaardapps → Bellen. Log hieronder in met hetzelfde CRM-account als op je computer.")
                            Text("Zet via de CRM een oproep klaar en bevestig hier met Bellen. Je gewone abonnement wordt gebruikt. Keer na het gesprek terug naar deze app; we synchroniseren alleen de bijbehorende CRM-oproep.")
                        }
                        Section("Los nummer bellen") {
                            TextField("Telefoonnummer", text: $model.dialNumber).keyboardType(.phonePad)
                            Button("Nummer bellen zonder CRM-registratie") { Task { await model.dialOtherNumber() } }.disabled(model.busy || model.dialNumber.isEmpty)
                        }
                        Section("Klaargezette oproepen") {
                            if model.jobs.isEmpty { Text("Nog geen oproepen. Kies in de CRM een prospect en tik op Klaarzetten op iPhone.") }
                            ForEach(model.jobs) { job in
                                VStack(alignment: .leading, spacing: 8) {
                                    Text(job.data.company).font(.headline)
                                    Text(job.data.workspace).font(.caption).foregroundStyle(.secondary)
                                    Text("\(job.data.name) · \(job.data.phone)")
                                    if job.data.state == "pending" {
                                        Button("Bellen via mijn abonnement") { Task { await model.dial(job) } }.disabled(model.busy)
                                    } else { Text("Gestart · wachten op oproepgegevens").font(.caption) }
                                }.padding(.vertical, 6)
                            }
                        }
                        Section { Text(model.message).font(.footnote) }
                    }.navigationTitle("Mijn oproepen").toolbar {
                        ToolbarItem(placement: .confirmationAction) { Button("Sluiten") { model.showQueue = false } }
                    }.refreshable { await model.refresh() }
                }.tint(teal)
            }
            .onOpenURL { url in
                guard url.scheme == "tel" else { return }
                model.dialNumber = String(url.absoluteString.dropFirst(4)).removingPercentEncoding ?? ""
                model.showQueue = true
            }
            .onChange(of: phase) { _, value in
                if value == .active { Task { await model.refresh() } }
            }
        }
    }
}
