--[[
Retoque de piel suave (2026-12-11): una correccion con la mascara IA "Piel facial" de Lightroom
(MaskSubType 3 = personas, MaskSubCategoryID 2 = piel facial; la misma que usan los ajustes adaptativos de Adobe
y tu ajuste "Rostro con mucha imperfeccion"). Lightroom calcula la mascara de cada foto solo.
Baja la textura y un poco la claridad (suaviza sin plastificar) y levanta apenas las sombras de la piel (ojeras).
Se aplica como un ajuste del plugin: al aplicar un ajuste con mascaras Lightroom las SUMA a las que ya tiene la foto.
]]

local LrApplication = import 'LrApplication'

local Piel = {}

Piel.NOMBRE_CORRECCION = 'After RAW - Piel suave'
Piel.COLECCION = 'After RAW - Piel suavizada (revisar)'
Piel.NOMBRES = { 'suave', 'normal', 'fuerte' }
Piel.CARA_MINIMA = 0.04 -- ancho de la cara mas grande / ancho de la foto: mas chica, no se nota la piel

-- textura, claridad, sombras (escala de Lightroom / 100). Tu ajuste propio usa textura -0.7 a -1: "fuerte" queda cerca
local VALORES = {
	{ -0.25, -0.05, 0.04 },
	{ -0.45, -0.10, 0.07 },
	{ -0.70, -0.15, 0.10 },
}

function Piel.nivel(v)
	return math.max(1, math.min(3, math.floor((tonumber(v) or 2) + 0.5)))
end

function Piel.correccion(nivel)
	local t, c, s = unpack(VALORES[Piel.nivel(nivel)])
	return {
		What = 'Correction', CorrectionActive = true, CorrectionAmount = 1,
		CorrectionName = Piel.NOMBRE_CORRECCION,
		CorrectionSyncID = string.format('AF7E4A11C0DE4F1E9D2B5A0000000%03d', Piel.nivel(nivel)),
		LocalExposure2012 = 0, LocalContrast2012 = 0, LocalHighlights2012 = 0, LocalShadows2012 = s,
		LocalWhites2012 = 0, LocalBlacks2012 = 0, LocalClarity2012 = c, LocalTexture = t, LocalDehaze = 0,
		LocalSaturation = 0, LocalTemperature = 0, LocalTint = 0, LocalSharpness = 0, LocalLuminanceNoise = 0,
		LocalMoire = 0, LocalDefringe = 0, LocalGrain = 0, LocalHue = 0, LocalCurveRefineSaturation = 100,
		CorrectionMasks = { {
			What = 'Mask/Image', MaskActive = true, MaskName = 'Piel facial', MaskBlendMode = 0, MaskInverted = false,
			MaskSyncID = string.format('AF7E4A11C0DE4F1E9D2B5A0000001%03d', Piel.nivel(nivel)),
			MaskValue = 1, MaskVersion = 1, MaskSubType = 3, MaskSubCategoryID = 2,
			ReferencePoint = '0.500000 0.500000', ErrorReason = 0,
		} },
	}
end

-- ya tiene el retoque (de una corrida anterior): no se suma otra vez
function Piel.yaTiene(ds)
	local grupos = type(ds) == 'table' and ds.MaskGroupBasedCorrections
	if type(grupos) ~= 'table' then return false end
	for _, g in ipairs(grupos) do
		if type(g) == 'table' and g.CorrectionName == Piel.NOMBRE_CORRECCION then return true end
	end
	return false
end

-- el ajuste del plugin con el nivel elegido (se crea la primera vez; nil si esta version de Lightroom no deja)
function Piel.preset(nivel)
	local nombre = 'After RAW - Piel ' .. Piel.NOMBRES[Piel.nivel(nivel)]
	local ok, preset = pcall(function()
		return LrApplication.addDevelopPresetForPlugin(_PLUGIN, nombre, { MaskGroupBasedCorrections = { Piel.correccion(nivel) } })
	end)
	if ok and preset then return preset end
	return nil
end

-- sin ajuste del plugin: se escribe la lista de mascaras de la foto + la nuestra
function Piel.ajustes(nivel, ds)
	local lista = {}
	if type(ds) == 'table' and type(ds.MaskGroupBasedCorrections) == 'table' then
		for _, g in ipairs(ds.MaskGroupBasedCorrections) do lista[#lista + 1] = g end
	end
	lista[#lista + 1] = Piel.correccion(nivel)
	return { MaskGroupBasedCorrections = lista }
end

-- aplica a una foto (dentro de withWriteAccessDo); preset puede ser nil
function Piel.aplicar(foto, nivel, preset, ds)
	if preset then
		foto:applyDevelopPreset(preset, _PLUGIN)
	else
		foto:applyDevelopSettings(Piel.ajustes(nivel, ds), 'After RAW: piel suave')
	end
end

return Piel
