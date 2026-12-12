--[[ Extras de plugin > Abrir After RAW…
Una sola ventana con pestañas (diseño aprobado por Pablo, 2026-12-09):
  Todo en un clic · Progreso · Revisar y deshacer · Mi estilo · Licencia
No trae lógica propia: "Ejecutar" guarda lo elegido en las mismas preferencias que usa TodoNucleo.lua
(todoRechazar, todoRevelar, todoByn, todoEncuadrar, todoRescatar, todoNivelRechazo, todoNivelRescate,
perfil, preset) y llama al flujo de siempre de "Todo en un clic", que mira las fotos, muestra su resumen con
los números reales y pide la confirmación antes de tocar nada. Al terminar vuelve a abrir esta ventana en
"Progreso" con los conteos.
Lo que todavía no existe en el código (calidez de día, cuántas pasan a B&N, deshacer por foto, licencia
con clave) se muestra deshabilitado.
]]
local LrApplication = import 'LrApplication'
local LrBinding = import 'LrBinding'
local LrColor = import 'LrColor'
local LrDialogs = import 'LrDialogs'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrView = import 'LrView'
local bind = LrView.bind

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local todo = require 'TodoNucleo'

local NOMBRE = Comun.NOMBRE -- 'After RAW'

-- colores (los de la maqueta: negro / gris oscuro, texto claro, azul de Adobe)
-- En Windows (Lightroom Classic) el diálogo modal sale claro y background_color no lo oscurece (captura de
-- Pablo, 2026-12-09): con OSCURO = false no se fuerza ningún color y el texto queda con el del sistema, que
-- siempre se lee. OSCURO = true prueba fondo negro + texto claro (solo si se confirma que el fondo sale oscuro).
local OSCURO = false
local FONDO = OSCURO and LrColor(0.11, 0.11, 0.11) or nil
local PANEL = OSCURO and LrColor(0.16, 0.16, 0.16) or nil
local TEXTO = OSCURO and LrColor(0.88, 0.88, 0.88) or nil
local TENUE = OSCURO and LrColor(0.58, 0.58, 0.58) or LrColor(0.38, 0.38, 0.38)

local NIVELES_RECHAZO = { 'rechaza muy pocas', 'rechaza pocas', 'normal', 'rechaza más', 'rechaza muchas' }
local NIVELES_RESCATE = { 'rescata muchas', 'rescata bastantes', 'normal', 'rescata pocas', 'solo caras muy nítidas' }

-- colecciones que crean los comandos del plugin (para "Revisar y deshacer")
local COLECCIONES = {
	{ 'After RAW - Rechazadas', 'Rechazada (bandera X)' },
	{ 'After RAW - Dudosas (revisar)', 'Marcada como dudosa (sin tocar)' },
	{ 'Encuadre automático', 'Encuadrada automáticamente' },
	{ 'Blanco y negro (repetidas)', 'Pasada a blanco y negro (repetida)' },
	{ 'After RAW - Imagen dentro de la imagen', 'Rescatada: recortada a una cara nítida' },
	{ 'Estilo cine', 'Estilo cine aplicado' },
}

-- "<catálogo o colección> · N fotos"
local function contexto(catalogo)
	local donde
	pcall(function()
		local fuentes = catalogo:getActiveSources()
		local f = fuentes and fuentes[1]
		if f and type(f) ~= 'string' and f.getName then donde = f:getName() end
	end)
	if not donde then
		donde = LrPathUtils.removeExtension(LrPathUtils.leafName(catalogo:getPath() or '')) or 'Catálogo'
	end
	local n = 0
	pcall(function() n = #catalogo:getTargetPhotos() end)
	return donde, n
end

local function coleccionesDelCatalogo(catalogo)
	local porNombre = {}
	pcall(function()
		for _, c in ipairs(catalogo:getChildCollections()) do porNombre[c:getName()] = c end
	end)
	return porNombre
end

-- lo que el plugin le hizo a la foto elegida (solo lectura: colecciones, bandera, copia virtual)
local function cambiosDeLaFoto(catalogo)
	local foto = catalogo:getTargetPhoto()
	if not foto then return 'Elegí una foto en la cuadrícula para ver qué le cambió ' .. NOMBRE .. '.', '' end
	local nombre = foto:getFormattedMetadata('fileName') or '?'
	if foto:getRawMetadata('isVirtualCopy') then
		nombre = nombre .. ' (' .. (foto:getFormattedMetadata('copyName') or 'copia virtual') .. ')'
	end
	local dentro = {}
	pcall(function()
		for _, c in ipairs(foto:getContainedCollections()) do dentro[c:getName()] = true end
	end)
	local lineas = {}
	for _, c in ipairs(COLECCIONES) do
		if dentro[c[1]] then lineas[#lineas + 1] = '•  ' .. c[2] .. '   (colección "' .. c[1] .. '")' end
	end
	local bandera = foto:getRawMetadata('pickStatus')
	lineas[#lineas + 1] = '•  Bandera ahora: ' .. (bandera == -1 and 'rechazada' or bandera == 1 and 'elegida' or 'sin bandera')
	if #lineas == 1 then table.insert(lineas, 1, '•  ' .. NOMBRE .. ' todavía no le cambió nada a esta foto.') end
	return nombre, table.concat(lineas, '\n')
end

local function titulo(f, texto)
	return f:static_text { title = texto, font = '<system/bold>', text_color = TEXTO }
end

local function texto(f, t, extra)
	local v = { title = t, text_color = TEXTO }
	for k, x in pairs(extra or {}) do v[k] = x end
	return f:static_text(v)
end

local function nota(f, t, extra)
	local v = { title = t, text_color = TENUE }
	for k, x in pairs(extra or {}) do v[k] = x end
	return f:static_text(v)
end

local function panel(f, contenido)
	contenido.background_color = PANEL
	contenido.margin = 10
	contenido.spacing = f:control_spacing()
	contenido.fill_horizontal = 1
	return f:column(contenido)
end

-- casilla: el texto va aparte para poder ponerle color claro sobre el fondo oscuro
local function casilla(f, clave, t, activa)
	return f:row {
		spacing = f:label_spacing(),
		f:checkbox { value = bind(clave), title = '', enabled = activa },
		f:static_text { title = t, text_color = (activa == false) and TENUE or TEXTO, width_in_chars = 40 },
	}
end

local function deslizador(f, clave, t, textoNivel, activo, notaDeshabilitado)
	return f:row {
		f:static_text { title = t, width = LrView.share 'etiquetaDesl', text_color = activo and TEXTO or TENUE },
		f:slider { value = bind(clave), min = 1, max = 5, integral = true, width = 200, enabled = activo },
		f:static_text { title = activo and bind(textoNivel) or (notaDeshabilitado or 'todavía no existe'),
			width_in_chars = 22, text_color = activo and TEXTO or TENUE },
	}
end

local function abrir(context, pestanaInicial)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local donde, nFotos = contexto(catalogo)
	local f = LrView.osFactory()
	local p = LrBinding.makePropertyTable(context)

	p.pestana = pestanaInicial or 'todo'
	p.rechazar = prefs.todoRechazar ~= false
	p.revelar = prefs.todoRevelar ~= false
	p.encuadrar = prefs.todoEncuadrar ~= false
	p.byn = prefs.todoByn ~= false
	p.rescatar = prefs.todoRescatar ~= false
	p.nivelRechazo = math.max(1, math.min(5, tonumber(prefs.todoNivelRechazo) or 3))
	p.nivelRescate = math.max(1, math.min(5, tonumber(prefs.todoNivelRescate) or 3))
	p.piel = prefs.todoPiel ~= false
	p.luz = prefs.todoLuz ~= false
	p.nivelPiel = math.max(1, math.min(3, tonumber(prefs.todoNivelPiel) or 2))
	-- deslizador 0..9: 0 = ninguna, 1 = 1 de cada 10, ... 8 = 1 de cada 3, 9 = 1 de cada 2
	p.bynNivel = (tonumber(prefs.todoBynCuantas) or 1) == 0 and 0 or math.max(1, math.min(9, 11 - (tonumber(prefs.todoBynDe) or 3)))
	p.perfil = prefs.perfil
	p.ajusteFinal = prefs.preset or ''
	p.intensidad = math.floor(Comun.intensidad(prefs) * 100 + 0.5)
	local function textoIntensidad() p.txtIntensidad = string.format('%d %%', math.floor((tonumber(p.intensidad) or 100) + 0.5)) end
	textoIntensidad()
	p:addObserver('intensidad', function()
		textoIntensidad()
		prefs.intensidad = math.floor((tonumber(p.intensidad) or 100) + 0.5) -- se guarda al moverlo
	end)

	local function actualizar()
		p.balance = p.revelar -- el balance por cámara va dentro de "Revelar" (predecir.py / aplicar.py)
		local n = 0
		for _, k in ipairs { 'rechazar', 'revelar', 'balance', 'encuadrar', 'byn', 'rescatar', 'piel', 'luz' } do
			if p[k] then n = n + 1 end
		end
		p.nActivos = n
		p.resumen = string.format('%d de 8 pasos activos sobre %d fotos. Antes de tocar nada te muestro cuántas '
			.. 'fotos cambia cada paso y te pido confirmación. Todo queda en un paso del historial: un Ctrl+Z lo deshace.',
			n, nFotos)
		local nR = math.floor((tonumber(p.nivelRechazo) or 3) + 0.5)
		local nS = math.floor((tonumber(p.nivelRescate) or 3) + 0.5)
		p.txtRechazo = NIVELES_RECHAZO[nR] or ''
		p.txtRescate = NIVELES_RESCATE[nS] or ''
		local nB = math.floor((tonumber(p.bynNivel) or 8) + 0.5)
		p.txtByn = nB == 0 and 'ninguna' or string.format('1 de cada %d%s', 11 - nB, nB == 8 and ' (normal)' or '')
		p.txtPiel = ({ 'suave', 'normal', 'fuerte' })[math.floor((tonumber(p.nivelPiel) or 2) + 0.5)] or ''
	end
	actualizar()
	for _, k in ipairs { 'rechazar', 'revelar', 'encuadrar', 'byn', 'rescatar', 'piel', 'luz', 'nivelRechazo', 'nivelRescate', 'nivelPiel', 'bynNivel' } do
		p:addObserver(k, actualizar)
	end
	Comun.enlazarRetoque(p, 'retoque', p, 'ajusteFinal')

	-- Revisar y deshacer
	p.fotoNombre, p.fotoCambios = cambiosDeLaFoto(catalogo)
	local cols = coleccionesDelCatalogo(catalogo)
	local conteos = {}
	for _, c in ipairs(COLECCIONES) do
		local col = cols[c[1]]
		if col then
			local ok, fotos = pcall(function() return col:getPhotos() end)
			conteos[#conteos + 1] = string.format('%s: %d', c[1], ok and #fotos or 0)
		end
	end
	p.conteos = #conteos > 0 and table.concat(conteos, '\n') or 'En este catálogo todavía no hay colecciones de ' .. NOMBRE .. '.'

	-- Progreso (el resumen de la última vez que se ejecutó desde esta ventana)
	p.progreso = prefs.ultimoResumen
		or ('Todavía no ejecutaste nada desde esta ventana.\n\nMientras corre, el avance se ve en la barra de progreso '
			.. 'de Lightroom (arriba a la izquierda), donde también se puede cancelar.')

	-- Mi estilo
	local NOMBRES_PERFIL = {
		aprendido = 'Lo que aprendió de tus ediciones', janos4 = 'Estilo After RAW (de fábrica)',
		graicard = 'Estilo alternativo (de fábrica)', comunidad = 'Un estilo de la comunidad',
	}
	local function textoEstilo()
		local t = 'Estilo activo: ' .. (NOMBRES_PERFIL[p.perfil] or tostring(p.perfil))
		if p.perfil == 'comunidad' and prefs.estiloNombre then t = t .. ' (' .. prefs.estiloNombre .. ')' end
		t = t .. '\nAjuste final después del revelado: ' .. Comun.nombreAjuste(p.ajusteFinal)
		return t
	end
	p.estiloTexto = textoEstilo()
	p:addObserver('perfil', function() p.estiloTexto = textoEstilo() end)
	p:addObserver('ajusteFinal', function() p.estiloTexto = textoEstilo() end)
	p.aprendido = Comun.resumen()

	local itemsPerfil = {
		{ title = NOMBRES_PERFIL.aprendido, value = 'aprendido' },
		{ title = NOMBRES_PERFIL.janos4, value = 'janos4' },
		{ title = NOMBRES_PERFIL.graicard, value = 'graicard' },
	}
	if Comun.remoto() then itemsPerfil[#itemsPerfil + 1] = { title = NOMBRES_PERFIL.comunidad, value = 'comunidad' } end

	local ANCHO = 640

	local tabTodo = f:tab_view_item {
		title = 'Todo en un clic', identifier = 'todo',
		f:column {
			background_color = FONDO, margin = 12, spacing = f:control_spacing(), width = ANCHO,
			panel(f, {
				titulo(f, 'Pasos'),
				casilla(f, 'rechazar', 'Rechazar desenfocadas, movidas y con ojos cerrados'),
				casilla(f, 'revelar', 'Revelar con mi estilo'),
				f:row {
					spacing = f:label_spacing(),
					f:checkbox { value = bind 'balance', title = '', enabled = false },
					f:static_text { title = 'Balance de blancos por cámara (va incluido en "Revelar")', text_color = TENUE },
				},
				casilla(f, 'encuadrar', 'Encuadre automático'),
				casilla(f, 'byn', 'Blanco y negro para repetidas'),
				casilla(f, 'rescatar', 'Rescatar caras nítidas de las rechazadas'),
				casilla(f, 'piel', 'Piel suave en las caras (textura y ojeras)'),
				casilla(f, 'luz', 'Aclarar el sujeto a contraluz y bajar el cielo quemado (máscaras IA)'),
			}),
			panel(f, {
				titulo(f, 'Estilo de revelado'),
				f:row {
					f:static_text { title = 'Estilo:', width = LrView.share 'etiquetaEstilo', text_color = TEXTO },
					f:popup_menu { value = bind 'perfil', items = itemsPerfil, width_in_chars = 34 },
				},
				f:row {
					f:static_text { title = 'Ajuste final:', width = LrView.share 'etiquetaEstilo', text_color = TEXTO },
					f:popup_menu { value = bind 'ajusteFinal', items = (Comun.opcionesPreset(prefs.preset)), width_in_chars = 34 },
				},
			}),
			panel(f, {
				titulo(f, 'Exigencia'),
				deslizador(f, 'nivelRechazo', 'Fotos a rechazar', 'txtRechazo', true),
				deslizador(f, 'nivelRescate', 'Caras a rescatar', 'txtRescate', true),
				f:row {
					f:static_text { title = 'Cuántas a B&N', width = LrView.share 'etiquetaDesl', text_color = TEXTO,
						tooltip = 'En cada tanda de fotos casi iguales, cuántas pasan a blanco y negro: de ninguna a 1 de cada 2. La mejor siempre queda en color.' },
					f:slider { value = bind 'bynNivel', min = 0, max = 9, integral = true, width = 200 },
					f:static_text { title = bind 'txtByn', width_in_chars = 22, text_color = TEXTO },
				},
				f:row {
					f:static_text { title = 'Piel suave', width = LrView.share 'etiquetaDesl', text_color = TEXTO },
					f:slider { value = bind 'nivelPiel', min = 1, max = 3, integral = true, width = 200 },
					f:static_text { title = bind 'txtPiel', width_in_chars = 22, text_color = TEXTO },
				},
			}),
			nota(f, bind 'resumen', { width = ANCHO - 24, height_in_lines = 2 }),
		},
	}

	local tabProgreso = f:tab_view_item {
		title = 'Progreso', identifier = 'progreso',
		f:column {
			background_color = FONDO, margin = 12, spacing = f:control_spacing(), width = ANCHO,
			panel(f, {
				titulo(f, 'Última ejecución'),
				texto(f, bind 'progreso', { width = ANCHO - 44, height_in_lines = 9 }),
			}),
		},
	}

	local tabRevisar = f:tab_view_item {
		title = 'Revisar y deshacer', identifier = 'revisar',
		f:column {
			background_color = FONDO, margin = 12, spacing = f:control_spacing(), width = ANCHO,
			panel(f, {
				titulo(f, bind 'fotoNombre'),
				texto(f, bind 'fotoCambios', { width = ANCHO - 44, height_in_lines = 6 }),
				f:row {
					f:push_button { title = 'Deshacer en esta foto', enabled = false },
					nota(f, 'Próximamente. Por ahora: Ctrl+Z, o el panel Historial de Revelar.'),
				},
			}),
			panel(f, {
				titulo(f, 'Colecciones de ' .. NOMBRE .. ' en este catálogo'),
				texto(f, bind 'conteos', { width = ANCHO - 44, height_in_lines = 6 }),
			}),
		},
	}

	local tabEstilo = f:tab_view_item {
		title = 'Mi estilo', identifier = 'estilo',
		f:column {
			background_color = FONDO, margin = 12, spacing = f:control_spacing(), width = ANCHO,
			panel(f, {
				titulo(f, 'Estilo activo'),
				texto(f, bind 'estiloTexto', { width = ANCHO - 44, height_in_lines = 2 }),
				f:row {
					f:static_text { title = 'Intensidad', width = 90, text_color = TEXTO },
					f:slider { value = bind 'intensidad', min = 0, max = 100, integral = true, width = 200 },
					f:static_text { title = bind 'txtIntensidad', width_in_chars = 6, text_color = TEXTO },
				},
				f:row {
					f:spacer { width = 90 },
					nota(f, 'Cuánto cambia After RAW cada foto en Todo en un clic (exposición, tono y balance por la piel). '
						.. 'Tu ajuste final se aplica siempre entero.'),
				},
			}),
			panel(f, {
				titulo(f, 'Lo que aprendió de tus ediciones'),
				texto(f, bind 'aprendido', { width = ANCHO - 44, height_in_lines = 10 }),
			}),
		},
	}

	local tabLicencia = f:tab_view_item {
		title = 'Licencia', identifier = 'licencia',
		f:column {
			background_color = FONDO, margin = 12, spacing = f:control_spacing(), width = ANCHO,
			panel(f, {
				titulo(f, 'Versión de prueba'),
				texto(f, NOMBRE .. ' ' .. Comun.VERSION[1] .. '.' .. Comun.VERSION[2]
					.. (Comun.remoto() and (Comun.conSesion() and ' · sesión iniciada' or ' · sin sesión') or '')),
				f:row {
					f:static_text { title = 'Clave:', text_color = TENUE },
					f:edit_field { value = '', enabled = false, width_in_chars = 32 },
					f:push_button { title = 'Activar', enabled = false },
				},
				nota(f, 'Próximamente. La cuenta y la licencia se manejan en Archivo > Administrador de módulos > ' .. NOMBRE .. '.'),
			}),
		},
	}

	-- logo oficial (Pablo, 2026-12-09): resources\logo.png 80x80; se muestra la copia de 40x40 (logo40.png)
	local cabecera = f:row {
		spacing = f:label_spacing(),
		f:picture { value = _PLUGIN:resourceId('resources/logo40.png'), width = 40, height = 40 },
		f:column {
			f:static_text { title = NOMBRE, font = '<system/bold>', text_color = TEXTO },
			f:static_text { title = donde .. ' · ' .. nFotos .. ' fotos', text_color = TENUE },
		},
	}

	local contenido = f:column {
		bind_to_object = p,
		background_color = FONDO,
		spacing = f:control_spacing(),
		cabecera,
		f:tab_view {
			value = bind 'pestana',
			tabTodo, tabProgreso, tabRevisar, tabEstilo, tabLicencia,
		},
	}

	local r = LrDialogs.presentModalDialog {
		title = string.format('%s · %s · %d fotos', NOMBRE, donde, nFotos),
		contents = contenido,
		actionVerb = 'Ejecutar',
		cancelVerb = 'Cerrar',
	}
	if r ~= 'ok' then return end

	-- guarda lo elegido donde lo lee "Todo en un clic"
	prefs.todoRechazar, prefs.todoRevelar, prefs.todoByn = p.rechazar, p.revelar, p.byn
	prefs.todoEncuadrar, prefs.todoRescatar = p.encuadrar, p.rescatar
	prefs.todoNivelRechazo, prefs.todoNivelRescate = p.nivelRechazo, p.nivelRescate
	prefs.todoLuz = p.luz
	local nB = math.max(0, math.min(9, math.floor((tonumber(p.bynNivel) or 8) + 0.5)))
	prefs.todoBynCuantas, prefs.todoBynDe = nB == 0 and 0 or 1, nB == 0 and 3 or 11 - nB
	prefs.todoPiel, prefs.todoNivelPiel = p.piel, math.max(1, math.min(3, math.floor((tonumber(p.nivelPiel) or 2) + 0.5)))
	prefs.perfil = p.perfil
	prefs.preset = p.ajusteFinal or ''
	if not (p.rechazar or p.revelar or p.encuadrar or p.byn or p.rescatar or p.piel or p.luz) then
		LrDialogs.message(NOMBRE, 'No hay ningún paso tildado: no hay nada para ejecutar.', 'info')
		return
	end

	local res = todo(context, 'todo')
	if type(res) == 'table' then
		prefs.ultimoResumen = string.format('%s · %s · %s\n\n'
			.. 'Rechazadas: %d\nEditadas: %d\nPasadas a blanco y negro: %d\nEncuadradas: %d\n'
			.. 'Rescatadas (caras nítidas): %d   + %d copias virtuales%s\n\n'
			.. 'Para volver atrás: Ctrl+Z (todo en un paso del historial; las copias virtuales, otro).',
			os.date('%d/%m/%Y %H:%M'), donde, nFotos .. ' fotos',
			res.rechazadas or 0, res.editadas or 0, res.byn or 0, res.encuadradas or 0, res.rescatadas or 0,
			res.copias or 0, (res.fallidas or 0) > 0 and ('\n' .. res.fallidas .. ' copias virtuales no se pudieron crear.') or '')
		LrFunctionContext.postAsyncTaskWithContext(NOMBRE, function(c2) abrir(c2, 'progreso') end)
	end
end

return abrir
