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
[assembly: System.Reflection.AssemblyVersion("6.0.0.0")]

static class Titan
{
    // Debe coincidir con "Abrir TITAN.cmd" e instalador\comun.ps1.
    const string HuellaNode = "F691BE7921D1E32D13307F3ED4EF16958D2EA36B69586C5A51043CBD220CA825";
    static Process servidor;
    static string direccion;
    static NotifyIcon icono;
    static string carpeta = AppDomain.CurrentDomain.BaseDirectory;

    [STAThread]
    static void Main()
    {
        bool unico;
        using (Mutex m = new Mutex(true, "TITAN-lanzador-6", out unico))
        {
            if (!unico)
            {
                MessageBox.Show("TITÁN ya está abierto. Usa su icono junto al reloj para abrir la ventana.", "TITÁN", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            Application.EnableVisualStyles();
            string error = Arrancar();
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

    static string Arrancar()
    {
        string node = Path.Combine(carpeta, @"runtime\node.exe");
        string inicio = Path.Combine(carpeta, "iniciar.cjs");
        if (!File.Exists(node)) return "Falta runtime\\node.exe. Reinstala TITÁN.";
        if (!File.Exists(inicio)) return "Falta iniciar.cjs. Reinstala TITÁN.";
        if (Huella(node) != HuellaNode) return "runtime\\node.exe no coincide con la huella fijada. TITÁN se detiene por seguridad.";

        ProcessStartInfo p = new ProcessStartInfo(node, "\"" + inicio + "\"");
        p.WorkingDirectory = carpeta;
        p.UseShellExecute = false;
        p.CreateNoWindow = true;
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
            return "No se pudo iniciar el servidor local: " + e.Message;
        }
        servidor.OutputDataReceived += delegate (object s, DataReceivedEventArgs a)
        {
            if (a.Data == null) return;
            Anotar(registro, a.Data);
            Match m = Regex.Match(a.Data, @"^http://127\.0\.0\.1:\d{1,5}/$");
            if (m.Success && direccion == null) { direccion = m.Value; listo.Set(); }
        };
        servidor.ErrorDataReceived += delegate (object s, DataReceivedEventArgs a) { if (a.Data != null) Anotar(registro, "ERROR " + a.Data); };
        servidor.BeginOutputReadLine();
        servidor.BeginErrorReadLine();

        if (!listo.WaitOne(20000)) return "El servidor local no respondió en 20 segundos. Revisa registro-lanzador.txt en la carpeta de TITÁN.";
        servidor.EnableRaisingEvents = true;
        servidor.Exited += delegate
        {
            if (icono != null) { icono.Visible = false; }
            MessageBox.Show("El servidor de TITÁN se ha detenido. Revisa registro-lanzador.txt.", "TITÁN", MessageBoxButtons.OK, MessageBoxIcon.Warning);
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
        string argumentos = "--app=" + direccion + " --new-window --window-size=1320,900";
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
            try { Process.Start(new ProcessStartInfo(n, argumentos) { UseShellExecute = false }); return; } catch { }
        }
        try { Process.Start(direccion); }
        catch { MessageBox.Show("Abre esta dirección en el navegador: " + direccion, "TITÁN"); }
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
