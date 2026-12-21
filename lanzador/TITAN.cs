// TITAN.exe: lanzador de TITÁN para Windows. Se compila con el csc.exe de .NET Framework 4
// que trae Windows (ver instalador\compilar.ps1). Sin conexión a internet.
// 1. Comprueba la huella de runtime\node.exe.  2. Arranca iniciar.cjs sin consola.
// 3. Abre TITÁN en una ventana propia (Chrome o Edge en modo aplicación).
// 4. Se queda junto al reloj: abrir ventana, carpeta de capturas o cerrar TITÁN.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("TITÁN")]
[assembly: System.Reflection.AssemblyProduct("TITÁN · Taller BMW E46")]
[assembly: System.Reflection.AssemblyVersion("7.0.0.0")]

static class Titan
{
    static Process servidor;
    static string direccion;
    static string entradaAgente;
    static bool modoAgente;
    static NotifyIcon icono;
    static string carpeta = AppDomain.CurrentDomain.BaseDirectory;

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--verificar")
        {
            Environment.ExitCode = VerificarMarco() ? 0 : 1;
            return;
        }
        modoAgente = args.Length == 1 && args[0] == "--agente";
        if (args.Length != 0 && !modoAgente) { Environment.ExitCode = 2; return; }
        bool unico;
        using (Mutex m = new Mutex(true, "TITAN-lanzador-6", out unico))
        {
            if (!unico)
            {
                MessageBox.Show("TITÁN ya está abierto. Usa su icono junto al reloj para abrir la ventana.", "TITÁN", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            Application.EnableVisualStyles();
            string pin = modoAgente ? PedirPin() : null;
            if (modoAgente && pin == null) return;
            string error;
            try { error = Arrancar(ref pin); }
            finally { pin = null; }
            if (error != null)
            {
                MessageBox.Show(error, "TITÁN no puede arrancar", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Parar();
                return;
            }
            CrearIcono();
            AbrirVentana();
            Application.Run();
            Parar();
        }
    }

    static string PedirPin()
    {
        using (Form ventana = new Form())
        using (TextBox entrada = new TextBox())
        using (Label mensaje = new Label())
        using (Button confirmar = new Button())
        using (Button cancelar = new Button())
        {
            ventana.Text = "TITÁN · Agente en simulación";
            ventana.StartPosition = FormStartPosition.CenterScreen;
            ventana.FormBorderStyle = FormBorderStyle.FixedDialog;
            ventana.ClientSize = new Size(420, 130);
            ventana.MaximizeBox = ventana.MinimizeBox = false;
            ventana.ShowInTaskbar = true;
            mensaje.Text = "Crea un PIN local de 6 a 12 dígitos para aprobar simulaciones.";
            mensaje.SetBounds(14, 14, 390, 26);
            entrada.SetBounds(14, 48, 390, 25);
            entrada.UseSystemPasswordChar = true;
            entrada.MaxLength = 12;
            confirmar.Text = "Abrir agente";
            confirmar.SetBounds(194, 89, 106, 28);
            confirmar.Enabled = false;
            confirmar.DialogResult = DialogResult.OK;
            cancelar.Text = "Cancelar";
            cancelar.SetBounds(308, 89, 96, 28);
            cancelar.DialogResult = DialogResult.Cancel;
            entrada.TextChanged += delegate { confirmar.Enabled = PinValido(entrada.Text); };
            ventana.AcceptButton = confirmar;
            ventana.CancelButton = cancelar;
            ventana.Controls.AddRange(new Control[]{mensaje, entrada, confirmar, cancelar});
            ventana.ActiveControl = entrada;
            try
            {
                return ventana.ShowDialog() == DialogResult.OK && PinValido(entrada.Text) ? entrada.Text : null;
            }
            finally { entrada.Clear(); }
        }
    }

    static bool PinValido(string valor)
    {
        return valor != null && Regex.IsMatch(valor, @"\A[0-9]{6,12}\z");
    }

    static string MarcoAgente(string linea, out string inicio)
    {
        inicio = null;
        if (linea == null || linea.Length > 160) return null;
        Match m = Regex.Match(linea,
            @"\ATITAN_AGENT_READY (http://127\.0\.0\.1:([1-9][0-9]{0,4})/agente/panel\?clave=[a-f0-9]{64})\z");
        int puerto;
        if (!m.Success || !Int32.TryParse(m.Groups[2].Value, out puerto) || puerto > 65535) return null;
        inicio = "http://127.0.0.1:" + m.Groups[2].Value + "/";
        return m.Groups[1].Value;
    }

    static bool VerificarMarco()
    {
        string clave = new string('a', 64), inicio;
        string original = "http://127.0.0.1:49152/agente/panel?clave=" + clave;
        if (MarcoAgente("TITAN_AGENT_READY " + original, out inicio) != original ||
            inicio != "http://127.0.0.1:49152/" ||
            !PinValido("123456") || !PinValido("123456789012") || PinValido("12345") ||
            PinValido("1234567890123") || PinValido("１２３４５６") || PinValido("123456\n")) return false;
        string[] invalidos = {
            original, original.Replace("127.0.0.1", "localhost"), original.Replace("127.0.0.1", "127.0.0.2"),
            original.Replace(":49152", ":65536"), original.Replace(":49152", ":0"),
            original.Replace("/agente/panel", "/otro"), original + "&extra=1",
            original.Replace(clave, new string('A', 64)), original + "\n"
        };
        for (int i = 1; i < invalidos.Length; ++i)
            if (MarcoAgente("TITAN_AGENT_READY " + invalidos[i], out inicio) != null || inicio != null) return false;
        return MarcoAgente(invalidos[0], out inicio) == null && inicio == null;
    }

    static string Arrancar(ref string pin)
    {
        string node = Path.Combine(carpeta, @"runtime\node.exe");
        string inicio = Path.Combine(carpeta, @"app\iniciar.cjs");
        if (!File.Exists(node)) return "Falta runtime\\node.exe. Reinstala TITÁN.";
        if (!File.Exists(inicio)) return "Falta app\\iniciar.cjs. Reinstala TITÁN.";
        string pinNode = HuellaNodeConfigurada();
        if (pinNode == null || Huella(node) != pinNode)
            return "runtime\\node.exe o su configuración no coincide con la huella fijada. TITÁN se detiene por seguridad.";

        ProcessStartInfo p = new ProcessStartInfo(node, "\"" + inicio + "\"");
        p.WorkingDirectory = carpeta;
        p.UseShellExecute = false;
        p.CreateNoWindow = true;
        p.RedirectStandardInput = modoAgente;
        if (modoAgente) p.Arguments += " --agente-ventana";
        p.RedirectStandardOutput = true;
        p.RedirectStandardError = true;
        p.EnvironmentVariables.Remove("NODE_OPTIONS");
        p.EnvironmentVariables.Remove("NODE_PATH");
        p.EnvironmentVariables["PSModulePath"] = Environment.ExpandEnvironmentVariables(@"%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules");
        p.EnvironmentVariables["TITAN_LANZADOR"] = "1";

        string registro = Path.Combine(carpeta, "registro-lanzador.txt");
        ManualResetEvent listo = new ManualResetEvent(false);
        try
        {
            servidor = Process.Start(p);
        }
        catch (Exception e)
        {
            return modoAgente ? "No se pudo iniciar el agente local." : "No se pudo iniciar el servidor local: " + e.Message;
        }
        servidor.OutputDataReceived += delegate (object s, DataReceivedEventArgs a)
        {
            if (a.Data == null) return;
            if (modoAgente)
            {
                if (direccion != null) return;
                string raiz;
                string privada = MarcoAgente(a.Data, out raiz);
                if (privada != null) { entradaAgente = privada; direccion = raiz; listo.Set(); }
                return;
            }
            Anotar(registro, a.Data);
            Match m = Regex.Match(a.Data, @"^http://127\.0\.0\.1:\d{1,5}/$");
            if (m.Success && direccion == null) { direccion = m.Value; listo.Set(); }
        };
        servidor.ErrorDataReceived += delegate (object s, DataReceivedEventArgs a) { if (!modoAgente && a.Data != null) Anotar(registro, "ERROR " + a.Data); };
        servidor.BeginOutputReadLine();
        servidor.BeginErrorReadLine();

        if (modoAgente)
        {
            try
            {
                servidor.StandardInput.WriteLine(pin);
                servidor.StandardInput.Close();
            }
            catch { return "No se pudo entregar el PIN al agente local."; }
            finally { pin = null; }
        }
        if (!listo.WaitOne(20000) && modoAgente) return "El agente local no respondió en 20 segundos.";
        if (direccion == null) return "El servidor local no respondió en 20 segundos. Revisa registro-lanzador.txt en la carpeta de TITÁN.";
        servidor.EnableRaisingEvents = true;
        servidor.Exited += delegate
        {
            if (icono != null) { icono.Visible = false; }
            MessageBox.Show(modoAgente ? "El agente local se ha detenido. Reinicia TITÁN para volver a abrirlo." : "El servidor de TITÁN se ha detenido. Revisa registro-lanzador.txt.", "TITÁN", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Application.Exit();
        };
        return null;
    }

    static void CrearIcono()
    {
        icono = new NotifyIcon();
        try { icono.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { icono.Icon = SystemIcons.Application; }
        icono.Text = "TITÁN";
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("Abrir TITÁN", null, delegate { AbrirVentana(); });
        menu.Items.Add("Abrir carpeta de capturas", null, delegate { AbrirCarpeta("capturas"); });
        menu.Items.Add("Abrir carpeta de copias", null, delegate { AbrirCarpeta("copias"); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Cerrar TITÁN", null, delegate { Application.Exit(); });
        icono.ContextMenuStrip = menu;
        icono.DoubleClick += delegate { AbrirVentana(); };
        icono.Visible = true;
        icono.ShowBalloonTip(4000, "TITÁN en marcha", "Si cierras la ventana, TITÁN sigue aquí. Para salir: clic derecho → Cerrar TITÁN.", ToolTipIcon.Info);
    }

    static void AbrirVentana()
    {
        if (direccion == null) return;
        string primerAcceso = Interlocked.Exchange(ref entradaAgente, null);
        string destino = primerAcceso ?? direccion;
        string argumentos = "--app=" + destino + " --new-window --window-size=1320,900";
        string[] navegadores = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe")
        };
        foreach (string n in navegadores)
        {
            if (!File.Exists(n)) continue;
            try { Process.Start(new ProcessStartInfo(n, argumentos) { UseShellExecute = false }); return; }
            catch
            {
                if (primerAcceso != null) { AvisarNavegadorAgente(); return; }
            }
        }
        try { Process.Start(destino); }
        catch
        {
            if (primerAcceso != null) AvisarNavegadorAgente();
            else MessageBox.Show("Abre esta dirección en el navegador: " + direccion, "TITÁN");
        }
    }

    static void AvisarNavegadorAgente()
    {
        MessageBox.Show("No se pudo abrir la ventana del agente. Cierra TITÁN y vuelve a iniciarlo para crear una sesión nueva.", "TITÁN");
    }

    static void AbrirCarpeta(string nombre)
    {
        string ruta = Path.Combine(carpeta, nombre);
        Directory.CreateDirectory(ruta);
        Process.Start("explorer.exe", "\"" + ruta + "\"");
    }

    static void Parar()
    {
        if (icono != null) { icono.Visible = false; icono.Dispose(); }
        try { if (servidor != null && !servidor.HasExited) { servidor.EnableRaisingEvents = false; servidor.Kill(); servidor.WaitForExit(3000); } } catch { }
    }

    static string HuellaNodeConfigurada()
    {
        string system = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        string powershell = Path.Combine(system, @"System32\WindowsPowerShell\v1.0\powershell.exe");
        const string command =
            "$ErrorActionPreference='Stop';" +
            "$c=Get-Content -Raw -Encoding UTF8 -LiteralPath 'escritorio/config.json'|ConvertFrom-Json;" +
            "if($c.version -ne 1 -or $c.node.sha256 -cnotmatch '\\A[0-9A-F]{64}\\z'){exit 2};" +
            "[Console]::Write($c.node.sha256)";
        ProcessStartInfo start = new ProcessStartInfo(
            powershell, "-NoProfile -NonInteractive -Command \"" + command + "\"");
        start.WorkingDirectory = carpeta;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.EnvironmentVariables["PSModulePath"] =
            Path.Combine(system, @"System32\WindowsPowerShell\v1.0\Modules");
        try
        {
            using (Process check = Process.Start(start))
            {
                if (!check.WaitForExit(5000))
                {
                    check.Kill();
                    return null;
                }
                if (check.ExitCode != 0) return null;
                string hash = check.StandardOutput.ReadToEnd();
                return Regex.IsMatch(hash, @"\A[0-9A-F]{64}\z") ? hash : null;
            }
        }
        catch { return null; }
    }

    static string Huella(string ruta)
    {
        using (SHA256 sha = SHA256.Create())
        using (FileStream f = File.OpenRead(ruta))
            return BitConverter.ToString(sha.ComputeHash(f)).Replace("-", "");
    }

    static readonly object cerrojo = new object();
    static void Anotar(string ruta, string linea)
    {
        lock (cerrojo)
        {
            try { File.AppendAllText(ruta, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + linea + Environment.NewLine); } catch { }
        }
    }
}
