import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  Unplug,
  ShoppingBag,
  Loader2,
  Link2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { siteMeta } from "@/data/ml";
import { api } from "@/lib/api";
import { useToast } from "@/context/toast-context";
import { num } from "@/lib/utils";

type MeliAccount = {
  id: string;
  nickname: string;
  site: string;
  email: string;
  mlUserId: string | null;
  isDefault: boolean;
  connectedAt: string | null;
  lastSync: string;
  health: string;
};

export function MercadoLibre() {
  const toast = useToast();
  const [accounts, setAccounts] = useState<MeliAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [st, list] = await Promise.all([
        api<{ configured: boolean }>("/meli/status"),
        api<MeliAccount[]>("/meli/accounts"),
      ]);
      setConfigured(st.configured);
      setAccounts(list);
    } catch {
      /* noop */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Mensaje de vuelta del OAuth (?ml=ok / ?ml=err)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const ml = p.get("ml");
    if (!ml) return;
    if (ml === "ok") toast("Cuenta de Mercado Libre conectada ✓", "success");
    else toast("No se pudo conectar: " + (p.get("msg") || "error"), "error");
    window.history.replaceState({}, "", window.location.pathname);
  }, [toast]);

  const startConnect = async () => {
    setConnecting(true);
    try {
      const { url } = await api<{ url: string }>("/meli/connect");
      window.location.href = url;
    } catch (e) {
      setConnecting(false);
      toast((e as Error).message || "No se pudo iniciar la conexión", "error");
    }
  };

  const syncData = async () => {
    setSyncing(true);
    try {
      const r = await api<{ items: number; orders: number }>("/meli/import", { method: "POST" });
      toast(`Importado: ${r.items} publicaciones y ${r.orders} ventas nuevas ✓`, "success");
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      toast((e as Error).message || "No se pudo importar", "error");
      setSyncing(false);
    }
  };

  const disconnect = async (acc: MeliAccount) => {
    if (!window.confirm(`¿Desconectar la cuenta ${acc.nickname}? Vas a dejar de sincronizar sus datos.`)) return;
    try {
      await api(`/meli/accounts/${acc.id}`, { method: "DELETE" });
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
      toast("Cuenta desconectada", "success");
    } catch (e) {
      toast((e as Error).message || "No se pudo desconectar", "error");
    }
  };

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Mercado Libre"
        subtitle="Conectá todas tus cuentas de Mercado Libre y gestionálas desde un solo lugar."
        actions={
          <div className="flex items-center gap-2">
            {accounts.length > 0 && (
              <Button variant="outline" onClick={syncData} disabled={syncing}>
                {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Sincronizar datos
              </Button>
            )}
            <Button onClick={startConnect} disabled={!configured || connecting}>
              {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Conectar cuenta
            </Button>
          </div>
        }
      />

      {!configured && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/[0.08] px-4 py-3 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          La conexión con Mercado Libre todavía no está configurada en el servidor (faltan las credenciales de la app).
        </div>
      )}

      {/* resumen */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Summary icon={ShoppingBag} label="Cuentas conectadas" value={num(accounts.length)} />
      </div>

      {loading ? (
        <div className="grid min-h-[200px] place-items-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {accounts.map((acc) => (
            <AccountCard key={acc.id} acc={acc} onDisconnect={() => disconnect(acc)} />
          ))}

          {/* add card */}
          <button
            onClick={startConnect}
            disabled={!configured || connecting}
            className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface/40 text-muted transition-colors hover:border-brand/50 hover:bg-surface hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-surface-2">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-sm font-medium">Conectar otra cuenta</span>
            <span className="max-w-[240px] text-center text-[12.5px] text-muted">
              Podés vincular tantas cuentas de Mercado Libre como necesites a esta cuenta de MADSJEEZ.
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function Summary({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof ShoppingBag;
  label: string;
  value: string;
}) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/12 text-brand">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[12.5px] text-muted">{label}</p>
        <p className="text-lg font-bold tracking-tight text-fg tnum">{value}</p>
      </div>
    </Card>
  );
}

function AccountCard({ acc, onDisconnect }: { acc: MeliAccount; onDisconnect: () => void }) {
  const site = siteMeta[acc.site as keyof typeof siteMeta] ?? { flag: "🌎", label: acc.site };
  const when = acc.connectedAt
    ? new Date(acc.connectedAt.includes("T") ? acc.connectedAt : acc.connectedAt.replace(" ", "T") + "Z")
    : null;

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#fff159] text-[13px] font-bold text-[#2d3277]">
          {acc.nickname.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold text-fg">{acc.nickname}</p>
            {acc.isDefault && <Badge tone="brand">Principal</Badge>}
            <Badge tone="success">Conectada</Badge>
          </div>
          <p className="truncate text-[12.5px] text-muted">
            {site.flag} {site.label}
            {acc.email ? ` · ${acc.email}` : ""}
            {acc.mlUserId ? ` · ID ${acc.mlUserId}` : ""}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-[12px] text-muted">
          <Link2 className="h-3.5 w-3.5" />
          {when ? `Conectada el ${when.toLocaleDateString("es-AR")}` : "Conectada"}
        </p>
        <Button variant="outline" size="sm" onClick={onDisconnect} className="text-danger">
          <Unplug className="h-3.5 w-3.5" />
          Desconectar
        </Button>
      </div>
    </Card>
  );
}
