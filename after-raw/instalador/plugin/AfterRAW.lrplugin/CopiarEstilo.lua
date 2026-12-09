--[[ Extras de plugin > Copiar estilo de una foto
Elegís un JPG de referencia y After RAW arma un ajuste preestablecido con su "clima": curva de tonos,
color de sombras y luces, saturación y el color de cada tono (piel incluida). Es aproximado: no copia
máscaras ni retoques puntuales, ni el balance de blancos (eso lo sigue poniendo After RAW foto por foto).
El ajuste queda en «Ajuste final» enseguida y en el panel Ajustes preestablecidos de Lightroom al reiniciarlo.
]]
local LrApplication = import 'LrApplication'
local LrBinding = import 'LrBinding'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrView = import 'LrView'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Cuenta = require 'Cuenta'

local TITULO = 'Copiar estilo de una foto'

local function pedirNombre(context, sugerido)
	local f = LrView.osFactory()
	local p = LrBinding.makePropertyTable(context)
	p.nombre = sugerido
	local r = LrDialogs.presentModalDialog {
		title = TITULO,
		contents = f:column {
			bind_to_object = p, spacing = f:control_spacing(),
			f:static_text { title = '¿Con qué nombre guardo este estilo?' },
			f:edit_field { value = LrView.bind 'nombre', width_in_chars = 40, immediate = true },
			f:static_text { title = 'Copia el color y el clima general de la foto. Es aproximado: no copia retoques\n'
				.. 'puntuales ni el balance de blancos (eso lo sigue poniendo After RAW en cada foto).', height_in_lines = 2 },
		},
		actionVerb = 'Crear estilo', cancelVerb = 'Cancelar',
	}
	if r ~= 'ok' then return nil end
	local nombre = ((p.nombre or ''):gsub('[\\/:*?"<>|\t\r\n]', ' '):gsub('^%s+', ''):gsub('%s+$', ''))
	if nombre == '' then nombre = sugerido end
	return nombre
end

LrFunctionContext.postAsyncTaskWithContext(TITULO, function(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local elegidos = LrDialogs.runOpenPanel {
		title = 'Elegí la foto de referencia (JPG)', prompt = 'Elegir', allowsMultipleSelection = false,
		canChooseFiles = true, canChooseDirectories = false, fileTypes = { 'jpg', 'jpeg', 'png' },
	}
	if not elegidos or not elegidos[1] then return end
	local foto = elegidos[1]
	local nombre = pedirNombre(context, 'Estilo de ' .. LrPathUtils.removeExtension(LrPathUtils.leafName(foto)))
	if not nombre then return end
	if LrFileUtils.exists(LrPathUtils.child(Comun.carpetaEstilosCopiados(), nombre .. '.txt'))
		and LrDialogs.confirm('Ya hay un estilo llamado «' .. nombre .. '»', '¿Lo reemplazo por este?', 'Reemplazar', 'Cancelar') ~= 'ok' then
		return
	end

	local prefs = cargarPrefs()
	local espera = LrDialogs.showModalProgressDialog {
		title = TITULO, caption = 'Mirando los colores y los tonos de la foto...', cannotCancel = true, functionContext = context,
	}
	local _, salida = Comun.python(prefs, { Comun.script('copiar_estilo.py'), foto, nombre,
		Comun.carpetaEstilosCopiados(), Comun.carpetaCameraRaw() })
	espera:done()
	local r = Comun.linea(salida, 'ESTILO')
	if not r then
		LrDialogs.message(TITULO, Comun.problema(salida), nil, 'critical')
		return
	end
	nombre = r[1]

	local seleccion = LrApplication.activeCatalog():getTargetPhotos()
	local hay = #seleccion
	local respuesta = LrDialogs.confirm('Listo: creé el estilo «' .. nombre .. '»',
		'Quedó en «Ajuste final» (en Todo en un clic y en Gestor de plugins › After RAW). '
		.. 'En el panel Ajustes preestablecidos de Lightroom aparece la próxima vez que lo abras, en «After RAW - Copiados».\n\n'
		.. '¿Querés usarlo como ajuste final desde ahora?',
		'Usarlo como ajuste final', 'No, gracias',
		hay > 0 and ('Aplicarlo ya a ' .. hay .. (hay == 1 and ' foto' or ' fotos') .. ' elegidas') or nil)
	if respuesta == 'ok' then
		prefs.preset = nombre
		LrDialogs.showBezel('Ajuste final: ' .. nombre)
	elseif respuesta == 'other' then
		local aplicar = Comun.ajusteFinal(nombre)
		if aplicar then
			LrApplication.activeCatalog():withWriteAccessDo(TITULO, function()
				for _, f in ipairs(seleccion) do aplicar(f) end
			end)
			LrDialogs.showBezel('Estilo aplicado a ' .. hay .. (hay == 1 and ' foto' or ' fotos'))
		end
	end
end)
