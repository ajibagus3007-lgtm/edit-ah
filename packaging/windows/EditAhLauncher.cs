using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace EditAhLauncher
{
    static class Program
    {
        private const string HealthUrl = "http://127.0.0.1:4174/api/health";
        private const string AppUrl = "http://127.0.0.1:4174";

        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string appRoot = ResolveAppRoot();
            if (appRoot == null)
            {
                MessageBox.Show(
                    "File engine EditAh! tidak ditemukan.\nPastikan Anda menjalankan installer EditAh-Setup-v1.0.exe terlebih dahulu.",
                    "EditAh! Desktop",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            if (!IsServerHealthy())
            {
                string nodeExe = FindNodeExecutable(appRoot);
                if (nodeExe == null)
                {
                    MessageBox.Show(
                        "Node.js belum ditemukan di komputer ini.\nGunakan installer Standalone (EditAh-Setup-v1.0-Standalone.exe) atau install Node.js LTS (https://nodejs.org).",
                        "EditAh! - Node.js Diperlukan",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                    return;
                }

                string serverScript = Path.Combine(appRoot, "packages", "engine", "dist", "server.js");
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = nodeExe;
                    psi.Arguments = "\"" + serverScript + "\"";
                    psi.WorkingDirectory = appRoot;
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.WindowStyle = ProcessWindowStyle.Hidden;

                    string existingPath = Environment.GetEnvironmentVariable("PATH") ?? "";
                    string runtimeDir = Path.Combine(appRoot, "runtime");
                    string prefix = "";
                    if (Directory.Exists(runtimeDir))
                    {
                        prefix += runtimeDir + ";";
                    }
                    if (existingPath.IndexOf(@"C:\Program Files\nodejs", StringComparison.OrdinalIgnoreCase) < 0)
                    {
                        prefix += @"C:\Program Files\nodejs;C:\Program Files\Git\cmd;";
                    }
                    psi.EnvironmentVariables["PATH"] = prefix + existingPath;

                    Process.Start(psi);
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Gagal menjalankan EditAh! Engine:\n" + ex.Message,
                        "EditAh! Desktop",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                bool ready = false;
                for (int i = 0; i < 32; i++)
                {
                    Thread.Sleep(250);
                    if (IsServerHealthy())
                    {
                        ready = true;
                        break;
                    }
                }

                if (!ready)
                {
                    MessageBox.Show(
                        "EditAh! Engine membutuhkan waktu terlalu lama untuk aktif di port 4174.\nPastikan port 4174 tidak dipakai aplikasi lain lalu coba lagi.",
                        "EditAh! Desktop",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }
            }

            LaunchAppWindow();
        }

        private static string ResolveAppRoot()
        {
            string baseDir = Application.StartupPath;
            string rel = Path.Combine("packages", "engine", "dist", "server.js");

            if (File.Exists(Path.Combine(baseDir, rel)))
            {
                return baseDir;
            }

            string parent2 = Path.GetFullPath(Path.Combine(baseDir, "..", ".."));
            if (File.Exists(Path.Combine(parent2, rel)))
            {
                return parent2;
            }

            return null;
        }

        private static string FindNodeExecutable(string appRoot)
        {
            // Priority 1: bundled zero-prerequisite runtime\node.exe
            string bundledNode = Path.Combine(appRoot, "runtime", "node.exe");
            if (File.Exists(bundledNode))
            {
                return bundledNode;
            }

            // Priority 2: standard Node.js install path
            string defaultNode = @"C:\Program Files\nodejs\node.exe";
            if (File.Exists(defaultNode))
            {
                return defaultNode;
            }

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] parts = pathEnv.Split(';');
            for (int i = 0; i < parts.Length; i++)
            {
                string dir = parts[i].Trim();
                if (dir.Length == 0) continue;
                try
                {
                    string candidate = Path.Combine(dir, "node.exe");
                    if (File.Exists(candidate))
                    {
                        return candidate;
                    }
                }
                catch
                {
                    // Ignore malformed PATH entries
                }
            }

            return null;
        }

        private static bool IsServerHealthy()
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(HealthUrl);
                req.Method = "GET";
                req.Timeout = 900;
                req.ReadWriteTimeout = 900;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    if (resp.StatusCode != HttpStatusCode.OK) return false;
                    using (Stream stream = resp.GetResponseStream())
                    {
                        if (stream == null) return false;
                        using (StreamReader reader = new StreamReader(stream))
                        {
                            string body = reader.ReadToEnd();
                            return body.IndexOf("\"ok\":true", StringComparison.OrdinalIgnoreCase) >= 0;
                        }
                    }
                }
            }
            catch
            {
                return false;
            }
        }

        private static void LaunchAppWindow()
        {
            string[] edgePaths = new string[]
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
            };

            for (int i = 0; i < edgePaths.Length; i++)
            {
                if (File.Exists(edgePaths[i]))
                {
                    try
                    {
                        ProcessStartInfo psi = new ProcessStartInfo();
                        psi.FileName = edgePaths[i];
                        psi.Arguments = "--app=" + AppUrl + " --window-size=1280,760";
                        psi.UseShellExecute = true;
                        Process.Start(psi);
                        return;
                    }
                    catch
                    {
                        // Try next browser option
                    }
                }
            }

            try
            {
                ProcessStartInfo fallback = new ProcessStartInfo();
                fallback.FileName = AppUrl;
                fallback.UseShellExecute = true;
                Process.Start(fallback);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "EditAh! Engine sudah berjalan di " + AppUrl + "\nGagal membuka browser otomatis: " + ex.Message,
                    "EditAh! Desktop",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
            }
        }
    }
}
