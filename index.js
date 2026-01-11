const { createApp, ref, onMounted, computed, reactive, toRaw } = Vue;

// Rinominiamo le costanti per evitare conflitti con i tipi globali del browser (es. window.Map, window.Text)
const OlMap = ol.Map;
const OlView = ol.View;
const OlImageLayer = ol.layer.Image;
const OlVectorLayer = ol.layer.Vector;
const OlStatic = ol.source.ImageStatic;
const OlVectorSource = ol.source.Vector;
const OlProjection = ol.proj.Projection;
const OlFeature = ol.Feature;
const OlPoint = ol.geom.Point;
const OlStyle = ol.style.Style;
const OlCircleStyle = ol.style.Circle;
const OlFill = ol.style.Fill;
const OlStroke = ol.style.Stroke;
const OlText = ol.style.Text;
const OlTranslate = ol.interaction.Translate;
const OlOverlay = ol.Overlay;

createApp({
	setup() {
		// --- DATI ---

		// SVG Base64 (Planimetria Ufficio Semplificata)
		const svgWidth = 1000;
		const svgHeight = 800;
		const extent = [0, 0, svgWidth, svgHeight]

		// const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgXml);
		const svgUrl = './map.svg';
		// const svgUrl = './tiger.svg';
		// const svgUrl = 'https://upload.wikimedia.org/wikipedia/commons/f/fd/Ghostscript_Tiger.svg';

		// Stato Reattivo
		const people = ref([
			{ id: 101, name: 'Mario', surname: 'Rossi', phone: '1234', x: 175, y: 150 },
			{ id: 102, name: 'Luca', surname: 'Bianchi', phone: '5678', x: 825, y: 225 },
			{ id: 103, name: 'Giulia', surname: 'Verdi', phone: '9012', x: 175, y: 600 },
			{ id: 104, name: 'Anna', surname: 'Neri', phone: '3456', x: 800, y: 300 },
			{ id: 105, name: 'Davide', surname: 'Costa', phone: '7890', x: 175, y: 350 }
		]);

		const movedLog = ref([]);

		// Variabili OpenLayers (non reattive per evitare problemi di Proxy)
		let map = null;
		let vectorSource = null;
		let popupOverlay = null;

		// --- COMPUTED ---
		const reversedLog = computed(() => {
			return [...movedLog.value].reverse();
		});

		// --- METODI ---
		const getInitials = (name, surname) => {
			return (name.charAt(0) + surname.charAt(0)).toUpperCase();
		};

		// Funzione per creare lo stile dei marker
		const createPersonStyle = (feature) => {
			const data = feature.get('personData');
			return new OlStyle({
				image: new OlCircleStyle({
					radius: 18,
					fill: new OlFill({ color: '#2563eb' }),
					stroke: new OlStroke({ color: '#ffffff', width: 2 })
				}),
				text: new OlText({
					text: getInitials(data.name, data.surname),
					fill: new OlFill({ color: '#fff' }),
					font: 'bold 12px sans-serif',
					offsetY: 1
				})
			});
		};

		const panToPerson = (person) => {
			if (!map) return;

			const features = vectorSource.getFeatures();
			const feature = features.find(f => f.get('personData').id === person.id);

			if (feature) {
				const geometry = feature.getGeometry();
				const view = map.getView();

				view.animate({
					center: geometry.getCoordinates(),
					duration: 500,
					zoom: 2.5
				});

				showPopup(feature);
			}
		};

		const showPopup = (feature) => {
			const coordinates = feature.getGeometry().getCoordinates();
			const data = feature.get('personData');

			const content = document.getElementById('popup-content');
			content.innerHTML = `
                        <div class="font-bold text-lg border-b pb-1 mb-2">${data.name} ${data.surname}</div>
                        <div class="text-gray-600"><i class="fa-solid fa-phone text-blue-500 mr-2"></i>${data.phone}</div>
                        <div class="text-xs text-gray-400 mt-2">ID: ${data.id}</div>
                    `;

			popupOverlay.setPosition(coordinates);
			document.getElementById('popup').style.display = 'block';
		};

		const closePopup = () => {
			popupOverlay.setPosition(undefined);
			document.getElementById('popup').style.display = 'none';
			return false;
		};

		// --- INITIALIZE MAP ---
		onMounted(() => {
			// 1. Proiezione per immagini statiche
			const projection = new OlProjection({
				code: 'office-pixels',
				units: 'pixels',
				extent: extent
			});

			// 2. Layer Immagine (SVG)
			const imageLayer = new OlImageLayer({
				source: new OlStatic({
					url: svgUrl,
					projection: projection,
					imageExtent: extent,
					imageLoadFunction: (image, src) => {
						fetch(src)
							.then((response) => response.text())
							.then((text) => {
								const xml = new DOMParser().parseFromString(text, 'image/svg+xml');
								const svg = xml.getElementsByTagName('svg')[0];
								// svg.setAttribute('width', overlay.Asset.Width);
								// svg.setAttribute('height', overlay.Asset.Height);
								svg.setAttribute('width', ol.extent.getWidth(extent));
								svg.setAttribute('height', ol.extent.getHeight(extent));
								const src =
									'data:image/svg+xml,' +
									encodeURIComponent(new XMLSerializer().serializeToString(xml));
								image.getImage().src = src;
							});
					},
				})
			});





				// 3. Layer Vettoriale per le Persone
				vectorSource = new OlVectorSource();

			people.value.forEach(p => {
				// USARE toRaw(p) è fondamentale qui:
				// OpenLayers non gradisce gli oggetti Proxy di Vue con i loro Symbol interni
				// quando vengono salvati dentro le feature.
				const rawPerson = toRaw(p);

				const feature = new OlFeature({
					geometry: new OlPoint([rawPerson.x, svgHeight - rawPerson.y]),
					personData: rawPerson
				});
				feature.setStyle(createPersonStyle(feature));
				feature.setId(rawPerson.id);
				vectorSource.addFeature(feature);
			});

			const vectorLayer = new OlVectorLayer({
				source: vectorSource
			});

			// 4. Overlay (Popup)
			popupOverlay = new OlOverlay({
				element: document.getElementById('popup'),
				autoPan: true,
				autoPanAnimation: { duration: 250 }
			});

			// 5. Creazione Mappa
			map = new OlMap({
				target: 'map',
				// layers: [imageLayer],
				layers: [imageLayer, vectorLayer],
				overlays: [popupOverlay],
				view: new OlView({
					projection: projection,
					// center: [svgWidth / 2, svgHeight / 2],
					//center: ol.extent.getCenter([svgWidth / 2, svgHeight / 2]),
					center: ol.extent.getCenter(extent),
					zoom: 1.5,
					// zoom: 0,
					maxZoom: 4,
					minZoom: 1
				}),
				// controls: []
			});

			// Gestione chiusura popup
			document.getElementById('popup-closer').onclick = closePopup;

			// Click sulla mappa
			map.on('singleclick', (evt) => {
				const feature = map.forEachFeatureAtPixel(evt.pixel, f => f);
				if (feature) {
					showPopup(feature);
				} else {
					closePopup();
				}
			});

			// Cursore
			map.on('pointermove', (e) => {
				const pixel = map.getEventPixel(e.originalEvent);
				const hit = map.hasFeatureAtPixel(pixel);
				map.getTargetElement().style.cursor = hit ? 'pointer' : '';
			});

			// 6. Interazione Drag and Drop
			const translateInteraction = new OlTranslate({
				layers: [vectorLayer],
				hitTolerance: 5
			});

			map.addInteraction(translateInteraction);

			translateInteraction.on('translateend', (evt) => {
				evt.features.forEach(feature => {
					const coords = feature.getGeometry().getCoordinates();
					const pData = feature.get('personData');

					const newX = coords[0];
					const newY = svgHeight - coords[1];

					// Aggiorna lo stato locale 'people'
					const personIndex = people.value.findIndex(p => p.id === pData.id);
					if (personIndex !== -1) {
						people.value[personIndex].x = newX;
						people.value[personIndex].y = newY;
					}

					// Registra log
					movedLog.value.push({
						id: pData.id,
						name: pData.name,
						timestamp: new Date(),
						x: newX,
						y: newY
					});

					// Aggiorna popup se necessario
					if (popupOverlay.getPosition() && feature === map.forEachFeatureAtPixel(map.getPixelFromCoordinate(popupOverlay.getPosition()), f => f)) {
						popupOverlay.setPosition(coords);
					}
				});
			});
		});

		return {
			people,
			movedLog,
			reversedLog,
			getInitials,
			panToPerson
		};
	}
}).mount('#app');
