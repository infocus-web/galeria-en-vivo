-- Preferencias del plugin con sus valores por defecto (se cambian en Archivo > Gestor de plugins).
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrPrefs = import 'LrPrefs'

-- el instalador de Windows (AfterRAW-Instalador.exe) deja el Python adentro del plugin, en python\python.exe;
-- el instalador viejo (y el de Mac) dejan en python.txt la ruta del Python propio del plugin
local function pythonDelInstalador()
	if WIN_ENV then
		local adentro = LrPathUtils.child(LrPathUtils.child(_PLUGIN.path, 'python'), 'python.exe')
		if LrFileUtils.exists(adentro) then return adentro end
	end
	local archivo = LrPathUtils.child(_PLUGIN.path, 'python.txt')
	if not LrFileUtils.exists(archivo) then return nil end
	local ruta = (LrFileUtils.readFile(archivo) or ''):gsub('^%s+', ''):gsub('%s+$', '')
	if ruta ~= '' and LrFileUtils.exists(ruta) then return ruta end
	return nil
end

return function()
	local prefs = LrPrefs.prefsForPlugin()
	local instalado = pythonDelInstalador()
	local porDefecto = MAC_ENV and 'python3' or 'python'
	local generico = prefs.python == 'python' or prefs.python == 'python3'
	local perdido = prefs.python and prefs.python:find('[/\\]') and not LrFileUtils.exists(prefs.python)
	if prefs.python == nil or prefs.python == '' or ((generico or perdido) and instalado) then
		prefs.python = instalado or porDefecto
	end
	if prefs.preset == nil then prefs.preset = '' end -- cada usuario elige el suyo en el Gestor de plugins
	if prefs.perfil == nil then prefs.perfil = 'janos4' end
	if tonumber(prefs.intensidad) == nil then prefs.intensidad = 100 end -- Intensidad (0-100), en el Gestor de plugins
	-- perfil de fabrica contra el que se compara lo aprendido (el ultimo elegido antes de aprender)
	if prefs.perfilBase == nil then
		prefs.perfilBase = (prefs.perfil == 'janos4' or prefs.perfil == 'graicard') and prefs.perfil or 'janos4'
	end
	return prefs
end
