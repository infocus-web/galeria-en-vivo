--[[
Extras de plugin > Copiar mi balance a la escena (Pablo 2026-12-16, Book Gianella).
Ningun automatico acierta siempre el balance. El fotografo corrige UNA foto de cada lugar y esto corre las fotos
del mismo lugar lo mismo que la corrigio:
  - Si After RAW anoto esa foto al terminar Todo en un clic (Correcciones), se copia el CORRIMIENTO: lo que la movio
    (temperatura en mired, matiz en puntos). Cada foto conserva su diferencia con las demas.
  - Si no hay anotacion (catalogo editado antes de la 1.27 o a mano), se copian la temperatura y el matiz tal cual,
    como Sincronizar de Lightroom.
Que fotos: si hay varias seleccionadas, esas (la activa es la referencia). Si hay una sola, las de su misma
carpeta tomadas seguidas, sin cortes de mas de CORTE segundos (en un book cambiar de lugar lleva 1 a 5 minutos;
en Gianella el santa rita es JPH01572-01580, con 93 y 239 s de corte antes y despues).
No toca: JPG (otra escala de balance), blanco y negro, ni las fotos que el fotografo ya corrigio a mano.
]]
local LrApplication = import 'LrApplication'
local LrDialogs = import 'LrDialogs'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

local Correcciones = require 'Correcciones'

local TITULO = 'Copiar mi balance a la escena'
local CORTE = 80 -- segundos
local TOCADA_K, TOCADA_TINTE = 100, 3 -- como Correcciones: menos que esto no es una correccion a mano
local TEMP_MIN, TEMP_MAX = 2000, 50000

local function ajustes(foto)
	local ok, ds = LrTasks.pcall(function() return foto:getDevelopSettings() end)
	if ok and type(ds) == 'table' then return ds end
end

local function esRaw(foto)
	local ok, f = LrTasks.pcall(function() return foto:getRawMetadata('fileFormat') end)
	return ok and f ~= 'JPG' and f ~= 'TIFF' and f ~= 'PSD' and f ~= 'PNG'
end

local function hora(foto)
	local ok, t = LrTasks.pcall(function() return foto:getRawMetadata('dateTimeOriginal') end)
	if ok and t then return t end
	ok, t = LrTasks.pcall(function() return foto:getRawMetadata('dateTime') end)
	return ok and t or nil
end

local function carpeta(foto)
	local ok, p = LrTasks.pcall(function() return foto:getRawMetadata('path') end)
	return ok and p and LrPathUtils.parent(p) or ''
end

local function uuid(foto)
	local ok, u = LrTasks.pcall(function() return foto:getRawMetadata('uuid') end)
	return ok and u or nil
end

local function nombre(foto)
	local ok, n = LrTasks.pcall(function() return foto:getFormattedMetadata('fileName') end)
	return ok and n or '?'
end

-- fotos de la misma carpeta tomadas seguidas, alrededor de la referencia
local function escena(catalogo, ref)
	local tRef, dir = hora(ref), carpeta(ref)
	if not tRef then return {} end
	local lista = {}
	for _, f in ipairs(catalogo:getAllPhotos()) do
		if carpeta(f) == dir then
			local t = hora(f)
			if t then lista[#lista + 1] = { foto = f, t = t } end
		end
	end
	table.sort(lista, function(a, b) return a.t < b.t end)
	local i0
	for i, x in ipairs(lista) do if x.foto == ref then i0 = i end end
	if not i0 then return {} end
	local a, b = i0, i0
	while a > 1 and lista[a].t - lista[a - 1].t <= CORTE do a = a - 1 end
	while b < #lista and lista[b + 1].t - lista[b].t <= CORTE do b = b + 1 end
	local res = {}
	for i = a, b do res[#res + 1] = lista[i].foto end
	return res
end

local function copiar(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	local catalogo = LrApplication.activeCatalog()
	local ref = catalogo:getTargetPhoto()
	if not ref then
		LrDialogs.message(TITULO, 'Elegí la foto a la que le corregiste el balance.', nil, 'info')
		return
	end
	if not esRaw(ref) then
		LrDialogs.message(TITULO, 'La foto elegida es JPG: el balance de un JPG no se puede copiar a un RAW. Elegí un RAW.', nil, 'info')
		return
	end
	local dsRef = ajustes(ref)
	local tRef, mRef = dsRef and tonumber(dsRef.Temperature), dsRef and tonumber(dsRef.Tint)
	if not tRef or not mRef or tRef < TEMP_MIN or tRef > TEMP_MAX then
		LrDialogs.message(TITULO, 'No pude leer el balance de la foto elegida.', nil, 'critical')
		return
	end
	local okR, anotado = LrTasks.pcall(Correcciones.anotado, catalogo)
	anotado = okR and anotado or {}
	local antesRef = anotado[uuid(ref) or ''] or {}
	local corrimiento = antesRef.Temperature and antesRef.Tint and antesRef.Temperature >= TEMP_MIN
	local dMired = corrimiento and (1e6 / tRef - 1e6 / antesRef.Temperature) or 0
	local dTinte = corrimiento and (mRef - antesRef.Tint) or 0
	if corrimiento and math.abs(tRef - antesRef.Temperature) < TOCADA_K and math.abs(dTinte) < TOCADA_TINTE then
		LrDialogs.message(TITULO, string.format('A %s no le cambiaste el balance (sigue en %d K / %+d como la dejó After RAW). '
			.. 'Corregila primero en Revelar y después usá esto.', nombre(ref), tRef, mRef), nil, 'info')
		return
	end

	local seleccion = catalogo:getTargetPhotos()
	local candidatas = (#seleccion > 1) and seleccion or escena(catalogo, ref)
	local cambios, saltadas = {}, 0
	for _, f in ipairs(candidatas) do
		if f ~= ref then
			local ds = ajustes(f)
			local t, m = ds and tonumber(ds.Temperature), ds and tonumber(ds.Tint)
			local antes = anotado[uuid(f) or ''] or {}
			local aMano = antes.Temperature and t and (math.abs(t - antes.Temperature) >= TOCADA_K
				or math.abs((m or 0) - (antes.Tint or 0)) >= TOCADA_TINTE)
			if not esRaw(f) or not ds or ds.ConvertToGrayscale or not t or not m or aMano then
				saltadas = saltadas + 1
			else
				local nt, nm
				if corrimiento then
					nt = math.floor(1e6 / (1e6 / t + dMired) / 10 + 0.5) * 10
					nm = math.floor(m + dTinte + 0.5)
				else
					nt, nm = tRef, mRef
				end
				nt = math.max(TEMP_MIN, math.min(TEMP_MAX, nt))
				nm = math.max(-150, math.min(150, nm))
				if math.abs(nt - t) >= 10 or nm ~= m then cambios[#cambios + 1] = { foto = f, t = nt, m = nm } end
			end
		end
	end
	if #cambios == 0 then
		LrDialogs.message(TITULO, 'No encontré otras fotos de esa escena para cambiar'
			.. (saltadas > 0 and string.format(' (%d saltadas: JPG, blanco y negro o ya corregidas a mano).', saltadas) or '.'), nil, 'info')
		return
	end
	local como = corrimiento
		and string.format('Las corro lo mismo que corregiste %s: %+d K aprox. y matiz %+d.', nombre(ref),
			math.floor(tRef - antesRef.Temperature + 0.5), math.floor(dTinte + 0.5))
		or string.format('Les pongo el mismo balance que %s: %d K / matiz %+d.', nombre(ref), tRef, mRef)
	local alcance = (#seleccion > 1) and 'las fotos seleccionadas' or 'las fotos tomadas seguidas en el mismo lugar'
	local r = LrDialogs.confirm(TITULO, string.format('%d fotos (%s). %s%s\nSe puede deshacer con Ctrl+Z o desde el historial.',
		#cambios, alcance, como, saltadas > 0 and string.format('\n%d no se tocan (JPG, blanco y negro o ya corregidas a mano).', saltadas) or ''),
		'Copiar', 'Cancelar')
	if r ~= 'ok' then return end
	catalogo:withWriteAccessDo(TITULO, function()
		for _, c in ipairs(cambios) do
			c.foto:applyDevelopSettings({ WhiteBalance = 'Custom', Temperature = c.t, Tint = c.m }, 'After RAW: balance copiado')
		end
	end, { timeout = 60 })
	LrDialogs.showBezel(string.format('Balance copiado a %d fotos', #cambios))
end

LrFunctionContext.postAsyncTaskWithContext(TITULO, copiar)
