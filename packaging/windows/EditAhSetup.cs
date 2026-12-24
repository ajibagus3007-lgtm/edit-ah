using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

namespace EditAhSetup
{
    public class SetupForm : Form
    {
        private Label statusLabel;
        private Button installBtn;
        private Button closeBtn;
        private CheckBox launchCheck;
        private ProgressBar progress;
        private string installDir;

        public SetupForm()
        {
            installDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "EditAh"
            );

            Text = "EditAh! v1.0 Setup";
            Size = new Size(460, 290);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = Color.FromArgb(17, 19, 24);
            ForeColor = Color.FromArgb(255, 253, 249);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                // Keep default icon if extraction fails
            }

            Panel header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = 68;
            header.BackColor = Color.FromArgb(255, 107, 26);

            Label brand = new Label();
            brand.Text = "EditAh! Desktop v1.0";
            brand.Font = new Font("Segoe UI", 16f, FontStyle.Bold);
            // Obsidian text on Tangerine per brand kit contrast rule (6.52:1 vs Cream 2.8:1)
            brand.ForeColor = Color.FromArgb(17, 19, 24);
            brand.Location = new Point(22, 12);
            brand.AutoSize = true;
            header.Controls.Add(brand);

            Label sub = new Label();
            sub.Text = "Ringan, cepat, Intel QSV ready untuk laptop harian.";
            sub.Font = new Font("Segoe UI", 9f, FontStyle.Regular);
            sub.ForeColor = Color.FromArgb(17, 19, 24);
            sub.Location = new Point(24, 42);
            sub.AutoSize = true;
            header.Controls.Add(sub);

            Controls.Add(header);

            Label pathLabel = new Label();
            pathLabel.Text = "Lokasi instalasi:\n" + installDir;
            pathLabel.Font = new Font("Segoe UI", 9f);
            pathLabel.ForeColor = Color.FromArgb(161, 161, 170);
            pathLabel.Location = new Point(24, 86);
            pathLabel.Size = new Size(400, 38);
            Controls.Add(pathLabel);

            progress = new ProgressBar();
            progress.Location = new Point(24, 130);
            progress.Size = new Size(396, 18);
            progress.Minimum = 0;
            progress.Maximum = 100;
            progress.Value = 0;
            Controls.Add(progress);

            statusLabel = new Label();
            statusLabel.Text = "Siap memasang EditAh! + shortcut Desktop & Start Menu.";
            statusLabel.Font = new Font("Segoe UI", 9f);
            statusLabel.ForeColor = Color.FromArgb(244, 244, 245);
            statusLabel.Location = new Point(24, 156);
            statusLabel.Size = new Size(396, 22);
            Controls.Add(statusLabel);

            launchCheck = new CheckBox();
            launchCheck.Text = "Jalankan EditAh! setelah instalasi selesai";
            launchCheck.Checked = true;
            launchCheck.ForeColor = Color.FromArgb(244, 244, 245);
            launchCheck.Font = new Font("Segoe UI", 9f);
            launchCheck.Location = new Point(24, 182);
            launchCheck.AutoSize = true;
            Controls.Add(launchCheck);

            installBtn = new Button();
            installBtn.Text = "Install Sekarang";
            installBtn.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            installBtn.BackColor = Color.FromArgb(255, 107, 26);
            installBtn.ForeColor = Color.FromArgb(17, 19, 24);
            installBtn.FlatStyle = FlatStyle.Flat;
            installBtn.FlatAppearance.BorderSize = 0;
            installBtn.Location = new Point(280, 210);
            installBtn.Size = new Size(140, 34);
            installBtn.Click += new EventHandler(OnInstallClick);
            Controls.Add(installBtn);

            closeBtn = new Button();
            closeBtn.Text = "Batal";
            closeBtn.Font = new Font("Segoe UI", 9f);
            closeBtn.BackColor = Color.FromArgb(24, 28, 35);
            closeBtn.ForeColor = Color.FromArgb(244, 244, 245);
            closeBtn.FlatStyle = FlatStyle.Flat;
            closeBtn.FlatAppearance.BorderColor = Color.FromArgb(39, 44, 54);
            closeBtn.Location = new Point(188, 210);
            closeBtn.Size = new Size(84, 34);
            closeBtn.Click += delegate { Close(); };
            Controls.Add(closeBtn);
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            installBtn.Enabled = false;
            closeBtn.Enabled = false;
            statusLabel.Text = "Mengekstrak paket EditAh!...";
            progress.Value = 20;
            Application.DoEvents();

            string tempDir = Path.Combine(Path.GetTempPath(), "editah-setup-" + Guid.NewGuid().ToString("N"));
            try
            {
                Directory.CreateDirectory(tempDir);
                string zipPath = Path.Combine(tempDir, "editah-app.zip");
                string scriptPath = Path.Combine(tempDir, "install-editah.ps1");

                ExtractResource("EditAh.AppZip", zipPath);
                progress.Value = 50;
                Application.DoEvents();

                string extractScript =
                    "$ErrorActionPreference = 'Stop'\r\n" +
                    "Add-Type -AssemblyName System.IO.Compression.FileSystem\r\n" +
                    "$dest = '" + installDir.Replace("'", "''") + "'\r\n" +
                    "$zip = '" + zipPath.Replace("'", "''") + "'\r\n" +
                    "if (-not (Test-Path $dest)) { New-Item -ItemType Directory -Force -Path $dest | Out-Null }\r\n" +
                    "$tmp = Join-Path $env:TEMP ('editah-ext-' + [Guid]::NewGuid().ToString('N'))\r\n" +
                    "[System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)\r\n" +
                    "Copy-Item -Path (Join-Path $tmp '*') -Destination $dest -Recurse -Force\r\n" +
                    "Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue\r\n" +
                    "$wsh = New-Object -ComObject WScript.Shell\r\n" +
                    "$exe = Join-Path $dest 'EditAh.exe'\r\n" +
                    "$ico = Join-Path $dest 'favicon.ico'\r\n" +
                    "$d = $wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'EditAh!.lnk'))\r\n" +
                    "$d.TargetPath = $exe; $d.WorkingDirectory = $dest; $d.IconLocation = $ico; $d.Description = 'EditAh! Desktop Video Editor'; $d.Save()\r\n" +
                    "$smDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'EditAh!'\r\n" +
                    "if (-not (Test-Path $smDir)) { New-Item -ItemType Directory -Force -Path $smDir | Out-Null }\r\n" +
                    "$s = $wsh.CreateShortcut((Join-Path $smDir 'EditAh!.lnk'))\r\n" +
                    "$s.TargetPath = $exe; $s.WorkingDirectory = $dest; $s.IconLocation = $ico; $s.Description = 'EditAh! Desktop Video Editor'; $s.Save()\r\n" +
                    "$uninstallPs = @'\r\n" +
                    "$ErrorActionPreference = 'SilentlyContinue'\r\n" +
                    "Add-Type -AssemblyName System.Windows.Forms\r\n" +
                    "$ans = [System.Windows.Forms.MessageBox]::Show('Hapus EditAh! Desktop beserta shortcut dari komputer ini?', 'Uninstall EditAh!', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Question)\r\n" +
                    "if ($ans -ne [System.Windows.Forms.DialogResult]::Yes) { exit 0 }\r\n" +
                    "Set-Location $env:TEMP\r\n" +
                    "Get-Process -Name 'EditAh' | Stop-Process -Force\r\n" +
                    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*EditAh*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }\r\n" +
                    "Start-Sleep -Milliseconds 400\r\n" +
                    "$dest = '" + installDir.Replace("'", "''") + "'\r\n" +
                    "Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'EditAh!.lnk') -Force\r\n" +
                    "Remove-Item (Join-Path ([Environment]::GetFolderPath('Programs')) 'EditAh!') -Recurse -Force\r\n" +
                    "Remove-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\EditAh' -Recurse -Force\r\n" +
                    "$cmd = \"timeout /t 2 /nobreak >nul & rmdir /s /q `\"$dest`\"\"\r\n" +
                    "Start-Process -FilePath 'cmd.exe' -ArgumentList \"/c $cmd\" -WorkingDirectory $env:TEMP -WindowStyle Hidden\r\n" +
                    "[System.Windows.Forms.MessageBox]::Show('EditAh! Desktop berhasil dihapus dari sistem.', 'Uninstall Selesai', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null\r\n" +
                    "'@\r\n" +
                    "$unPsPath = Join-Path $dest 'Uninstall-EditAh.ps1'\r\n" +
                    "Set-Content -Path $unPsPath -Value $uninstallPs -Encoding UTF8\r\n" +
                    "$unCmdPath = Join-Path $dest 'Uninstall-EditAh.cmd'\r\n" +
                    "Set-Content -Path $unCmdPath -Value \"@echo off`r`npowershell.exe -NoProfile -ExecutionPolicy Bypass -File `\"%~dp0Uninstall-EditAh.ps1`\"`r`necho EditAh! berhasil dihapus.`r`n\" -Encoding ASCII\r\n" +
                    "$sizeBytes = (Get-ChildItem -Path $dest -Recurse -File | Measure-Object -Property Length -Sum).Sum\r\n" +
                    "$sizeKb = [int][Math]::Max(1, [Math]::Round($sizeBytes / 1024))\r\n" +
                    "$regPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\EditAh'\r\n" +
                    "New-Item -Path $regPath -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'DisplayName' -Value 'EditAh! Desktop' -PropertyType String -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'DisplayVersion' -Value '1.0.0' -PropertyType String -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'Publisher' -Value 'Ajie Bagus Maulana' -PropertyType String -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'InstallLocation' -Value $dest -PropertyType String -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'DisplayIcon' -Value $ico -PropertyType String -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'UninstallString' -Value (\"powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `\"$unPsPath`\"\") -PropertyType String -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null\r\n" +
                    "New-ItemProperty -Path $regPath -Name 'EstimatedSize' -Value $sizeKb -PropertyType DWord -Force | Out-Null\r\n";

                File.WriteAllText(scriptPath, extractScript);

                statusLabel.Text = "Memasang file & membuat shortcut...";
                progress.Value = 75;
                Application.DoEvents();

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "powershell.exe";
                psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + scriptPath + "\"";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;

                Process proc = Process.Start(psi);
                proc.WaitForExit();
                if (proc.ExitCode != 0)
                {
                    throw new Exception("Gagal mengekstrak paket (exit " + proc.ExitCode + ").");
                }

                progress.Value = 100;
                statusLabel.Text = "Selesai! EditAh! berhasil dipasang.";

                if (launchCheck.Checked)
                {
                    string exePath = Path.Combine(installDir, "EditAh.exe");
                    if (File.Exists(exePath))
                    {
                        ProcessStartInfo launchPsi = new ProcessStartInfo();
                        launchPsi.FileName = exePath;
                        launchPsi.WorkingDirectory = installDir;
                        launchPsi.UseShellExecute = true;
                        Process.Start(launchPsi);
                    }
                }

                MessageBox.Show(
                    "EditAh! v1.0 berhasil dipasang di:\n" + installDir + "\n\nShortcut Desktop dan Start Menu siap digunakan.\nBisa di-uninstall kapan saja lewat Control Panel / Settings > Installed Apps.",
                    "EditAh! Setup Selesai",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
                Close();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Instalasi gagal:\n" + ex.Message,
                    "EditAh! Setup Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                installBtn.Enabled = true;
                closeBtn.Enabled = true;
                statusLabel.Text = "Instalasi dibatalkan karena kesalahan.";
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempDir))
                    {
                        Directory.Delete(tempDir, true);
                    }
                }
                catch
                {
                    // Best-effort temp cleanup
                }
            }
        }

        private static void ExtractResource(string resourceName, string targetPath)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream input = asm.GetManifestResourceStream(resourceName))
            {
                if (input == null)
                {
                    throw new Exception("Resource installer tidak ditemukan: " + resourceName);
                }
                using (FileStream output = new FileStream(targetPath, FileMode.Create, FileAccess.Write))
                {
                    byte[] buffer = new byte[65536];
                    int read;
                    while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        output.Write(buffer, 0, read);
                    }
                }
            }
        }

        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm());
        }
    }
}
