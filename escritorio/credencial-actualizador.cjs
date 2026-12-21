'use strict';

const { execFile } = require('node:child_process');
const { win32 } = require('node:path');
const { promisify } = require('node:util');
const ejecutarPowerShell = promisify(execFile);

// The caller supplies only the repository; the secret stays in the child until
// it is returned on its private stdout pipe. Do not retain or log that output.
function comando(repositorio) {
  return [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -TypeDefinition @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'using System.Text;',
    'public static class TitanActualizadorCred {',
    '  [StructLayout(LayoutKind.Sequential)] struct Credential {',
    '    public uint Flags, Type; public IntPtr TargetName, Comment;',
    '    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;',
    '    public uint CredentialBlobSize; public IntPtr CredentialBlob;',
    '    public uint Persist, AttributeCount; public IntPtr Attributes, TargetAlias, UserName;',
    '  }',
    '  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]',
    '  static extern bool CredRead(string target, uint type, uint flags, out IntPtr ptr);',
    '  [DllImport("advapi32.dll", ExactSpelling=true)] static extern void CredFree(IntPtr ptr);',
    '  public static string Read(string target) {',
    '    IntPtr ptr;',
    '    if (!CredRead(target, 1, 0, out ptr)) return null;',
    '    try {',
    '      var c = (Credential)Marshal.PtrToStructure(ptr, typeof(Credential));',
    '      if (c.CredentialBlobSize == 0 || c.CredentialBlobSize > 2048 || c.CredentialBlob == IntPtr.Zero) return null;',
    '      var data = new byte[(int)c.CredentialBlobSize];',
    '      try {',
    '        Marshal.Copy(c.CredentialBlob, data, 0, data.Length);',
    '        var enc = data.Length >= 2 && data[1] == 0 ? Encoding.Unicode : new UTF8Encoding(false, true);',
    '        return enc.GetString(data).TrimEnd((char)0);',
    '      } finally { Array.Clear(data, 0, data.Length); }',
    '    } finally { CredFree(ptr); }',
    '  }',
    '}',
    "'@",
    "[Console]::Write([TitanActualizadorCred]::Read('TITAN Actualizaciones " + repositorio + "'))",
  ].join('\r\n');
}

async function cargarCredencial(
  repositorio,
  { ejecutar = ejecutarPowerShell, plataforma = process.platform } = {},
) {
  if (
    plataforma !== 'win32' ||
    typeof repositorio !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}(?![\s\S])/.test(repositorio) ||
    /\/\.{1,2}$/.test(repositorio)
  )
    return null;
  try {
    const windows = process.env.SystemRoot;
    if (!windows || !win32.isAbsolute(windows)) return null;
    const exe = win32.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const comandoCodificado = Buffer.from(comando(repositorio), 'utf16le').toString('base64');
    const salida = await ejecutar(
      exe,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', comandoCodificado],
      { windowsHide: true, timeout: 10000, maxBuffer: 4096, encoding: 'utf8' },
    );
    const token = salida && salida.stdout;
    // GitHub fine-grained and classic personal access tokens, no blanks or controls.
    return typeof token === 'string' &&
      /^(?:github_pat_|ghp_)[A-Za-z0-9_]{20,250}(?![\s\S])/.test(token)
      ? token
      : null;
  } catch {
    return null;
  }
}

module.exports = { cargarCredencial };
