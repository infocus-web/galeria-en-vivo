--[[
Mascaras IA de Lightroom sin pasar por Revelar (2026-12-11): se escriben como datos de la foto (igual que los
ajustes adaptativos de Adobe y que Aftershoot) y Lightroom calcula cada mascara solo.
  Sujeto (MaskSubType 1): contraluz, la cara mucho mas oscura que el fondo -> mas exposicion y sombras, con las
    altas luces cuidadas (vestidos blancos). calidad.py dice cuanto (columna "sujeto", escala de Lightroom /4).
  Cielo (MaskSubType 2): cielo quemado con algo de azul -> baja altas luces y un poco la exposicion.
La lista de mascaras de la foto se escribe entera: va la que ya tenia + las nuestras (applyDevelopSettings
reemplaza la lista).
]]

local Mascaras = {}

Mascaras.COLECCION = 'After RAW - Sujeto y cielo (revisar)'
Mascaras.SUJETO = 'After RAW - Aclarar sujeto'
Mascaras.CIELO = 'After RAW - Bajar cielo'

local function base(nombre, sync)
	return {
		What = 'Correction', CorrectionActive = true, CorrectionAmount = 1, CorrectionName = nombre,
		CorrectionSyncID = sync,
		LocalExposure2012 = 0, LocalContrast2012 = 0, LocalHighlights2012 = 0, LocalShadows2012 = 0,
		LocalWhites2012 = 0, LocalBlacks2012 = 0, LocalClarity2012 = 0, LocalTexture = 0, LocalDehaze = 0,
		LocalSaturation = 0, LocalTemperature = 0, LocalTint = 0, LocalSharpness = 0, LocalLuminanceNoise = 0,
		LocalMoire = 0, LocalDefringe = 0, LocalGrain = 0, LocalHue = 0, LocalCurveRefineSaturation = 100,
	}
end

local function mascara(nombre, subtipo, sync)
	return { What = 'Mask/Image', MaskActive = true, MaskName = nombre, MaskBlendMode = 0, MaskInverted = false,
		MaskSyncID = sync, MaskValue = 1, MaskVersion = 1, MaskSubType = subtipo,
		ReferencePoint = '0.500000 0.500000', ErrorReason = 0 }
end

function Mascaras.sujeto(exposicion)
	local c = base(Mascaras.SUJETO, 'AF7E4A11C0DE4F1E9D2B5A0000002001')
	c.LocalExposure2012 = math.max(0, math.min(0.15, tonumber(exposicion) or 0))
	c.LocalShadows2012 = 0.2
	c.LocalHighlights2012 = -0.3
	c.CorrectionMasks = { mascara('Sujeto', 1, 'AF7E4A11C0DE4F1E9D2B5A0000002002') }
	return c
end

function Mascaras.cielo()
	local c = base(Mascaras.CIELO, 'AF7E4A11C0DE4F1E9D2B5A0000003001')
	c.LocalExposure2012 = -0.05
	c.LocalHighlights2012 = -0.4
	c.LocalSaturation = 0.1
	c.CorrectionMasks = { mascara('Cielo', 2, 'AF7E4A11C0DE4F1E9D2B5A0000003002') }
	return c
end

-- nombres de las correcciones que ya tiene la foto (para no sumar dos veces la misma)
function Mascaras.nombres(ds)
	local t = {}
	local grupos = type(ds) == 'table' and ds.MaskGroupBasedCorrections
	if type(grupos) == 'table' then
		for _, g in ipairs(grupos) do
			if type(g) == 'table' and g.CorrectionName then t[g.CorrectionName] = true end
		end
	end
	return t
end

-- las de la foto + las nuevas, para applyDevelopSettings
function Mascaras.lista(ds, nuevas)
	local lista = {}
	if type(ds) == 'table' and type(ds.MaskGroupBasedCorrections) == 'table' then
		for _, g in ipairs(ds.MaskGroupBasedCorrections) do lista[#lista + 1] = g end
	end
	for _, c in ipairs(nuevas) do lista[#lista + 1] = c end
	return { MaskGroupBasedCorrections = lista }
end

return Mascaras
