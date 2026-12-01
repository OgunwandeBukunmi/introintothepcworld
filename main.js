import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';


const lenis = new Lenis();

lenis.on("scroll", ScrollTrigger.update)

gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
})

gsap.ticker.lagSmoothing(0)

// ==========================================
// 1. SCENE, CAMERA AND RENDERER
// ==========================================
function createGradientBackground(width = window.innerWidth, height = window.innerHeight) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');

    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.hypot(cx, cy);

    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, '#12142a');
    g.addColorStop(0.5, '#0a0b16');
    g.addColorStop(1, '#05060a');

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
}

const scene = new THREE.Scene();

scene.background = new THREE.Color("#12142A")
// scene.background = new THREE.Color(
//     getComputedStyle(document.body).backgroundColor || 'blue'
// );

const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
);

const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,

});
// renderer.setClearColor(0x000000, 0);

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;

document.querySelector('.model').appendChild(renderer.domElement);


// ==========================================
// 2. ENVIRONMENTAL LIGHTING
// ==========================================

// Keep ambient light low.
// We want the internal lights to do most of the work.

const ambientLight = new THREE.AmbientLight(
    0xffffff,
    0.35
);

scene.add(ambientLight);
// scene.background = new THREE.Color(0x0B0F19)
// const gridHelper = new THREE.GridHelper(20, 20);
// scene.add(gridHelper);

// const axesHelper = new THREE.AxesHelper(5);
// scene.add(axesHelper);

// Main studio light

const keyLight = new THREE.DirectionalLight(
    0xffffff,
    2.0
);

keyLight.position.set(5, 8, 6);
keyLight.castShadow = true;

keyLight.shadow.mapSize.set(2048, 2048);

scene.add(keyLight);


// Soft blue rim light

const rimLight = new THREE.DirectionalLight(
    0x4b6cff,
    1.5
);

rimLight.position.set(-5, 3, -5);

scene.add(rimLight);


// Subtle fill light

const fillLight = new THREE.DirectionalLight(
    0x8b5cf6,
    0.7
);

fillLight.position.set(-5, 2, 5);

scene.add(fillLight);


// ==========================================
// 3. INTERNAL PC LIGHTING
// ==========================================

// Helper function for creating internal lights.

function createInternalLight(color, intensity, distance, position) {

    const light = new THREE.PointLight(
        color,
        intensity,
        distance,
        2
    );

    light.position.set(
        position.x,
        position.y,
        position.z
    );

    scene.add(light);

    return light;
}


// Purple light: motherboard / GPU area

const purpleLight = createInternalLight(
    0x8b5cf6,
    35,
    5,
    { x: 0, y: 0.5, z: 0 }
);


// Cyan light: upper components / RAM

const cyanLight = createInternalLight(
    0x00d9ff,
    22,
    4,
    { x: -0.8, y: 1.3, z: 0.3 }
);


// Blue light: bottom of case

const blueLight = createInternalLight(
    0x365cff,
    25,
    4,
    { x: 0.5, y: -1, z: 0.5 }
);


// Pink light: opposite side of motherboard

const pinkLight = createInternalLight(
    0xff38b8,
    15,
    3.5,
    { x: 1, y: 0.5, z: -0.5 }
);


// ==========================================
// 4. LOAD PC MODEL
// ==========================================

let model;
let controls;
let pivot;
let maxDim;
let cpuModel;
let motherBoardModel;
let motherBoardLoaded = false;
let motherBoardMaterials;
let ramStickModel;
let ramStickLoaded = false;
let ramStickMaterials;
let ramLight;
let ssdModel;
let ssdLoaded = false;
let ssdMaterials;
let cpuMaterials;
let PcMaterials;
let pcLoaded = false;
let cpuLoaded = false;
let cameraRigInitialized = false;
let websiteLoaded = false;

// ==========================================
// ASSET LOADER & PROGRESS MANAGER
// ==========================================

const loaderText = document.querySelector('#loader p');

function dismissLoader() {
    if (websiteLoaded) return;
    websiteLoaded = true;

    const loaderEl = document.getElementById('loader');
    if (!loaderEl) return;

    gsap.to(loaderEl, {
        opacity: 0,
        duration: 0.8,
        ease: "power2.out",
        onComplete: () => {
            loaderEl.remove();
            ScrollTrigger.refresh();
        }
    });
}

const loadingManager = new THREE.LoadingManager(
    // onLoad
    () => {
        if (pcLoaded && cpuLoaded && motherBoardLoaded && ramStickLoaded && ssdLoaded) {
            dismissLoader();
        }
    },
    // onProgress
    (url, itemsLoaded, itemsTotal) => {
        const percent = Math.round((itemsLoaded / itemsTotal) * 100);
        if (loaderText) {
            loaderText.textContent = `Loading experience... ${percent}%`;
        }
    },
    // onError
    (url) => {
        console.error('Error loading asset:', url);
    }
);

const loader = new GLTFLoader(loadingManager);

function storePcBaseOpacities() {
    PcMaterials.forEach((mat) => {
        mat.userData.baseOpacity = mat.opacity;
    });
}


function setPcVisibility(v) {
    PcMaterials.forEach((mat) => {
        mat.opacity = mat.userData.baseOpacity * v;
    });
}

// function getEachPcMaterialOpacity() {
//     if (!pcLoaded) return;
//     const materialsAndOpacity = {}

//     PcMaterials.traverse((node) => {
//         if (!node.isMesh) return;

//         const originalMaterials = Array.isArray(node.material)
//             ? node.material
//             : [node.material];

//         originalMaterials.forEach((material) => {
//             if (materialsAndOpacity[material.name]) materialsAndOpacity[material.name] = material.opacity;
//             materialsAndOpacity[material.name] = material.opacity
//         })


//     })
//     return materialsAndOpacity
// }

function isMobile() {
    const isNarrowScreen = window.innerWidth <= 768 || window.matchMedia('(max-width: 768px)').matches;
    const isMobileUA = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent) && window.innerWidth <= 1024);

    return isNarrowScreen || isMobileUA;
}
const ismobile = isMobile();
const mobileScalar = isMobile() ? 0.6 : 1;


function getModelMaterials(model, initialOpacity = 1, transparent = true) {
    const materials = [];

    model.traverse((node) => {
        if (!node.isMesh) return;

        const originalMaterials = Array.isArray(node.material)
            ? node.material
            : [node.material];

        // Clone materials so we can modify them independently
        const clonedMaterials = originalMaterials.map((material) => {
            const clone = material.clone();

            clone.transparent = transparent;
            if (initialOpacity == 1) {
                clone.opacity = material.opacity;
            } else {
                clone.opacity = initialOpacity;
            }

            clone.depthWrite = material.depthWrite;
            clone.needsUpdate = true;

            materials.push(clone);

            return clone;
        });

        node.material = Array.isArray(node.material)
            ? clonedMaterials
            : clonedMaterials[0];
    });

    return materials;
}

function tryInitCameraRig() {
    if (!pcLoaded || !cpuLoaded || cameraRigInitialized || !motherBoardLoaded || !ramStickLoaded || !ssdLoaded) return;

    cameraRigInitialized = true;

    initCameraRig();
    dismissLoader();
}

const dracoLoader = new DRACOLoader();
// Point to the official Google CDN decoder files (or host them locally in your public folder)
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');

// 3. Attach Draco to the GLTF loader
loader.setDRACOLoader(dracoLoader);

// Load SSD model
loader.load("./assets/newssd.glb", (gltf) => {
    const ssd = gltf.scene;

    // Enable shadows and basic material tweaks
    ssd.traverse((node) => {
        if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;

            const materials = Array.isArray(node.material)
                ? node.material
                : [node.material];

            materials.forEach((material) => {
                if (!material) return;
                if (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) {
                    material.envMapIntensity = 1.5;
                    material.needsUpdate = true;
                }
            });
        }
    });

    // Store reference for later use
    ssdModel = ssd;

    // Center the model
    ssdModel.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(ssd);
    const center = box.getCenter(new THREE.Vector3());
    ssdModel.position.sub(center);

    // Scale to fit the scene
    ssdModel.scale.setScalar(0.15 * mobileScalar);

    ssdModel.position.set(0.6, 0.32, -1);
    ssdModel.rotation.set(
        THREE.MathUtils.degToRad(180),
        THREE.MathUtils.degToRad(180),
        THREE.MathUtils.degToRad(-90)
    );

    // Ensure a pivot exists and add the SSD model
    if (!pivot) {
        pivot = new THREE.Group();
        scene.add(pivot);
    }
    pivot.add(ssdModel);

    // Create materials FIRST
    ssdMaterials = getModelMaterials(ssdModel, 0, true);

    // Only now mark the SSD as loaded
    ssdLoaded = true;
    tryInitCameraRig();
}, undefined, (error) => {
    console.error("Error loading SSD model:", error);
});

// Load RAM Stick model
loader.load("./assets/ram_stick.glb", (gltf) => {
    const ramStick = gltf.scene;

    // Enable shadows and basic material tweaks
    ramStick.traverse((node) => {
        if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;

            const materials = Array.isArray(node.material)
                ? node.material
                : [node.material];

            materials.forEach((material) => {
                if (!material) return;
                if (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) {
                    material.envMapIntensity = 1.5;
                    material.needsUpdate = true;
                }
            });
        }
    });

    // Store reference for later use
    ramStickModel = ramStick;

    // Center the model
    ramStickModel.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(ramStick);
    const center = box.getCenter(new THREE.Vector3());
    ramStickModel.position.sub(center);

    // Scale to fit the scene
    ramStickModel.scale.setScalar(0.9 * mobileScalar);


    ramStickModel.position.set(0.2, 0.8, 0);
    ramStickModel.rotation.set(
        THREE.MathUtils.degToRad(90),
        0,
        0
    );

    // Ensure a pivot exists and add the RAM stick
    if (!pivot) {
        pivot = new THREE.Group();
        scene.add(pivot);
    }
    pivot.add(ramStickModel);

    // Internal light just a little to the right of the RAM stick (starts inactive at intensity 0)
    ramLight = new THREE.PointLight(0x00d9ff, 0, 3, 2);
    ramLight.position.set(0.6, 0.8, 0.1);
    pivot.add(ramLight);

    // Create materials FIRST
    ramStickMaterials = getModelMaterials(ramStickModel, 0, true);

    // Only now mark the RAM stick as loaded
    ramStickLoaded = true;
    tryInitCameraRig();
}, undefined, (error) => {
    console.error("Error loading RAM stick model:", error);
});

// Load Motherboard model
loader.load("./assets/motherboard-compressed.glb", (gltf) => {
    const motherboard = gltf.scene;

    // Enable shadows and basic material tweaks
    motherboard.traverse((node) => {
        if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;

            const materials = Array.isArray(node.material)
                ? node.material
                : [node.material];

            materials.forEach((material) => {
                if (!material) return;
                if (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) {
                    material.envMapIntensity = 1.5;
                    material.needsUpdate = true;
                }
            });
        }
    });

    // Store reference for later use
    motherBoardModel = motherboard;

    // Center the model
    motherBoardModel.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(motherboard);
    const center = box.getCenter(new THREE.Vector3());
    motherBoardModel.position.sub(center);

    // Scale to fit the scene

    motherBoardModel.scale.setScalar(0.1 * mobileScalar);


    motherBoardModel.position.set(2, -0.7, -1);
    motherBoardModel.rotation.set(
        THREE.MathUtils.degToRad(90),
        0,
        THREE.MathUtils.degToRad(90)
    );

    // Ensure a pivot exists and add the motherboard
    if (!pivot) {
        pivot = new THREE.Group();
        scene.add(pivot);
    }
    pivot.add(motherBoardModel);

    // Create materials FIRST
    motherBoardMaterials = getModelMaterials(motherBoardModel, 0);

    // Only now mark the motherboard as loaded
    motherBoardLoaded = true;
    tryInitCameraRig();
}, undefined, (error) => {
    console.error("Error loading Motherboard model:", error);
});


loader.load("./assets/cpu.glb", (gltf) => {

    const cpu = gltf.scene;

    cpu.traverse((node) => {

        if (node.isMesh) {

            node.castShadow = true;
            node.receiveShadow = true;

            const materials = Array.isArray(node.material)
                ? node.material
                : [node.material];

            materials.forEach((material) => {

                if (!material) return;

                if (material.isMeshStandardMaterial ||
                    material.isMeshPhysicalMaterial) {

                    material.envMapIntensity = 1.5;

                    // Preserve existing roughness and metalness.
                    // Don't overwrite every material with the same values.

                    // Slightly enhance existing emissive materials.
                    if (material.emissive &&
                        material.emissive.getHex() !== 0) {

                        material.emissiveIntensity = Math.max(
                            material.emissiveIntensity || 0,
                            1.5
                        );

                    }

                    material.needsUpdate = true;
                }

            });
            // renderer.setClearColor(0x000000, 0);

        }

    });

    cpuModel = cpu;

    cpuModel.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(cpuModel);
    const center = box.getCenter(new THREE.Vector3());

    // Center the CPU model
    cpuModel.position.sub(center);

    // Apply CPU rotation
    cpuModel.rotation.order = "YXZ";
    cpuModel.rotation.set(
        THREE.MathUtils.degToRad(90),
        THREE.MathUtils.degToRad(-90),
        0
    );



    // Reduce size

    cpuModel.scale.setScalar(0.13 * mobileScalar);

    // Position underneath PC

    cpuModel.position.set(0.4, 0.9, -0.75);

    if (ismobile) {
        cpuModel.position.set(0.4, 0.3, -0.9);
    }

    // Ensure pivot exists and add CPU model
    if (!pivot) {
        pivot = new THREE.Group();
        scene.add(pivot);
    }
    pivot.add(cpuModel);

    cpuMaterials = getModelMaterials(cpuModel, 0, true);


    cpuLoaded = true;
    tryInitCameraRig();

}, undefined, (error) => {
    console.error('Error loading CPU model:', error);
});


loader.load(
    './assets/pc-compressed.glb',

    (gltf) => {

        model = gltf.scene;

        // ----------------------------------
        // Material enhancement
        // ----------------------------------

        model.traverse((node) => {

            if (node.isMesh) {

                node.castShadow = true;
                node.receiveShadow = true;

                const materials = Array.isArray(node.material)
                    ? node.material
                    : [node.material];

                materials.forEach((material) => {

                    if (!material) return;



                    if (material.isMeshStandardMaterial ||
                        material.isMeshPhysicalMaterial) {

                        material.envMapIntensity = 1.5;

                        // Preserve existing roughness and metalness.
                        // Don't overwrite every material with the same values.

                        // Slightly enhance existing emissive materials.
                        if (material.emissive &&
                            material.emissive.getHex() !== 0) {

                            material.emissiveIntensity = Math.max(
                                material.emissiveIntensity || 0,
                                1.5
                            );

                        }

                        material.needsUpdate = true;
                    }

                });
                // renderer.setClearColor(0x000000, 0);

            }

        });
        // renderer.setClearColor(0x000000, 0);


        // ----------------------------------
        // Center model
        // ----------------------------------

        model.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(model);

        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());

        // Ensure pivot exists
        if (!pivot) {
            pivot = new THREE.Group();
            scene.add(pivot);
        }
        // Center PC model relative to pivot

        model.position.sub(center);
        model.scale.setScalar(mobileScalar)
        PcMaterials = getModelMaterials(model, 1);
        pivot.add(model);



        // Rotate around the actual center
        pivot.rotation.y = THREE.MathUtils.degToRad(90);
        pivot.rotation.x = THREE.MathUtils.degToRad(-5);


        // ----------------------------------
        // Position internal lights relative
        // to the model's actual dimensions.
        // ----------------------------------

        maxDim = Math.max(size.x, size.y, size.z);

        purpleLight.position.set(
            0,
            size.y * 0.1,
            0
        );

        cyanLight.position.set(
            -size.x * 0.2,
            size.y * 0.25,
            size.z * 0.2
        );

        blueLight.position.set(
            -size.x * 0.1,
            -size.y * 0.35,
            size.z * 0.2
        );

        pinkLight.position.set(
            size.x * 0.25,
            size.y * 0.1,
            -size.z * 0.2
        );


        // Scale light distances relative to the PC.

        purpleLight.distance = maxDim * 2;
        cyanLight.distance = maxDim * 1.5;
        blueLight.distance = maxDim * 1.5;
        pinkLight.distance = maxDim * 1.5;


        // ----------------------------------
        // CAMERA
        // ----------------------------------


        // controls = new OrbitControls(
        //     camera,
        //     renderer.domElement
        // );

        // controls.enableDamping = true;
        // controls.dampingFactor = 0.05;

        // controls.target.set(0, 0, 0);

        // controls.minDistance = maxDim * 0.8;
        // controls.maxDistance = maxDim * 4;

        // controls.update();

        camera.position.set(
            0,
            maxDim * 0.4,
            maxDim * 2.2
        );

        camera.lookAt(0, 0, 0);
        console.log(camera.position, camera.rotation, pivot.rotation)



        pcLoaded = true;
        storePcBaseOpacities()
        tryInitCameraRig();
        animate();

    },

    undefined,

    (error) => {
        console.error('Error loading PC model:', error);
    }
);


// ----------------------------------
// ORBIT CONTROLS
// ----------------------------------




// ==========================================
// 5. BLOOM POST PROCESSING
// ==========================================

const composer = new EffectComposer(renderer);

const renderPass = new RenderPass(scene, camera);

composer.addPass(renderPass);


const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(
        window.innerWidth,
        window.innerHeight
    ),
    1.1,  // Strength
    0.65, // Radius
    0.75  // Threshold
);

composer.addPass(bloomPass);


// ==========================================
// 6. ANIMATION LOOP
// ==========================================

function animate() {

    requestAnimationFrame(animate);

    // if (controls) {
    //     controls.update();
    // }

    composer.render();

}


// ==========================================
// 7. RESIZE HANDLING
// ==========================================

window.addEventListener('resize', () => {

    camera.aspect = window.innerWidth / window.innerHeight;

    camera.updateProjectionMatrix();

    renderer.setSize(
        window.innerWidth,
        window.innerHeight
    );

    renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, 2)
    );

    composer.setSize(
        window.innerWidth,
        window.innerHeight
    );

    if (scene.background && scene.background.dispose) {
        scene.background.dispose();
    }
    scene.background = createGradientBackground();

});
// renderer.setClearColor(0x000000, 0);


// ==========================================
// 8. DEBUG CAMERA POSITION
// ==========================================

window.addEventListener('keydown', (event) => {

    if (event.key === 'p' || event.key === 'P') {

        console.log('Camera Position:', camera.position);
        console.log('Camera Rotation:', camera.rotation);
        console.log("Pivot Rotation", pivot.rotation)

    }

});
// renderer.setClearColor(0x000000, 0);
// Camera Position: Vector3x: -11.951875713001922y: 2.007661025767618z: -4.08503784190984[[Prototype]]: Object

let mobile_camera_position = {
    case: {
        position: {
            x: -1.5,
            y: 0.8750640328277354,
            z: 8.5,
        },
        rotation: {
            x: -0.08657298970400916,
            y: -0.0240704228860636,
            z: -0.057429841496520855,
        }
    },
    power_unit: {
        position: {
            x: -4,
            y: -0.8819570000000005,
            z: 5.950762,


        },
        rotation: {
            x: -0.042880137162020146,
            y: -0.94193474909260905,
            z: -0.018348557837522914,
        }
    },
    fans: {
        position: {
            x: -3,
            y: 0.30893107434197853,
            z: 5.778306544893073
        },
        rotation: {
            x: -0.042880137162020146,
            y: -0.94193474909260905,
            z: -0.018348557837522914,
        }
    },
    gpu: {
        position: {
            x: -1.4853510491643662,
            y: 0.2204834852244933,
            z: 6.4185546790032433,
        }, rotation: {
            x: -0.1467517771872176,
            y: 0.15237819262238645,
            z: 0.007555248725368487,
        }
    },
    motherboard: {
        position: {
            x: -3.0500688564238345,
            y: 0.10901899886160302,
            z: 2.948513504013912,
        },
        rotation: {
            x: -0.019068002798039073,
            y: -0.5672829621218044,
            z: -0.0102469331801587,
        }
    },
    cpu: {
        position: {
            x: -3.0500688564238345,
            y: 0.10901899886160302,
            z: 2.948513504013912,
        },
        rotation: {
            x: -0.019068002798039073,
            y: -0.5672829621218044,
            z: -0.0102469331801587,
        }
    },
    ram: {
        position: {
            x: -1.1154943566019,
            y: 0.79709281939167,
            z: 0.5221722765495925,
        },
        rotation: {
            x: 0,
            y: -1.089052620706051,
            z: 0,
        }
    }, ssd: {
        position: {
            x: -0.797763127133508,
            y: 0.3876641068123296,
            z: 0.32152538268055,
        },
        rotation: {
            x: -0.06257548945128902,
            y: -0.1537042678346618,
            z: -0.013267222313644678,
        }
    }, creator: {
        position: {
            x: -0.54333204159996837,
            y: 1.075013436054889,
            z: 13.575013436054889,
        },
        rotation: {
            x: -0.19273393546552606,
            y: 0.021117557986651526,
            z: 0.004120896780184453,
        }
    }



}
let camera_position = {
    case: {
        position: {
            x: -3,
            y: 0.8750640328277354,
            z: 8.5,
        },
        rotation: {
            x: -0.08657298970400916,
            y: -0.0240704228860636,
            z: -0.057429841496520855,
        }
    },
    power_unit: {
        position: {
            x: -1.6853510000000003,
            y: -0.58843699999999695,
            z: 3.6185549999999987
        },
        rotation: {
            x: -0.5383605499426589,
            y: -0.009489595270738579,
            z: 0.0020839904901246474,
        }
    },
    fans: {
        position: {
            x: -0.5,
            y: 0.5819570000000005,
            z: 3.950762,


        },
        rotation: {
            x: -0.042880137162020146,
            y: -0.44193474909260905,
            z: -0.018348557837522914,
        }
    },
    gpu: {
        position: {
            x: -1.4853510491643662,
            y: 0.2204834852244933,
            z: 3.4185546790032433,
        }, rotation: {
            x: -0.1467517771872176,
            y: 0.15237819262238645,
            z: 0.007555248725368487,
        }
    },
    motherboard: {
        position: {
            x: -1.797763127133508,
            y: 0.7876641068123296,
            z: 2.82152538268055,
        },
        rotation: {
            x: -0.06257548945128902,
            y: -0.61337042678346618,
            z: -0.013267222313644678,
        }
    },
    cpu: {
        position: {
            x: -1.948675995729844,
            y: 0.809666999728427,
            z: 1.92328006705481,
        },
        rotation: {
            x: 0.0029031092230898557,
            y: -0.71598722096022618,
            z: -0.0006221722765495925,
        }
    },
    ram: {
        position: {
            x: -1.8485154943566019,
            y: 0.839709281939167,
            z: -0.9221722765495925,
        },
        rotation: {
            x: 0,
            y: -1.789052620706051,
            z: 0,
        }
    }, ssd: {
        position: {
            x: -0.797763127133508,
            y: 0.3876641068123296,
            z: -0.12152538268055,
        },
        rotation: {
            x: -0.06257548945128902,
            y: -0.0337042678346618,
            z: -0.013267222313644678,
        }
    }, creator: {
        position: {
            x: -0.014333204159996837,
            y: 2.075013436054889,
            z: 11.075013436054889,
        },
        rotation: {
            x: -0.19273393546552606,
            y: 0.021117557986651526,
            z: 0.004120896780184453,
        }
    }



}
// -0.000835298626989277,
function initCaseScroll() {
    const caseRotation = new THREE.Euler(
        camera_position.case.rotation.x,
        camera_position.case.rotation.y,
        camera_position.case.rotation.z,
        'XYZ'
    );

    const caseQuaternion = new THREE.Quaternion()
        .setFromEuler(caseRotation);
    // Captured AFTER the loader has set the camera, so start values are correct
    const startQuat = camera.quaternion.clone();
    const endQuat = caseQuaternion.clone();
    const lookProgress = { t: 0 };

    const caseTimeline = gsap.timeline({
        scrollTrigger: {
            trigger: "#case",
            start: "top bottom",
            end: "top 25%",
            scrub: true,
            markers: true,
            invalidateOnRefresh: true,
        }
    });
    caseTimeline
        .to(camera.position, {
            x: -2.5,
            y: camera.position.y - 0.5,
            z: camera.position.z - 2.5,
            ease: "none"
        }, 0)
        .to(pivot.rotation, {
            y: THREE.MathUtils.degToRad(-65),
            x: THREE.MathUtils.degToRad(-15),
            ease: "none"
        }, 0)
}

function initFanScroll() {
    const fansRotation = new THREE.Euler(
        camera_position.fans.rotation.x,
        camera_position.fans.rotation.y,
        camera_position.fans.rotation.z,
        'XYZ'
    );

    const fansQuaternion = new THREE.Quaternion()
        .setFromEuler(fansRotation);
    // Captured AFTER the loader has set the camera, so start values are correct
    const startQuat = camera.quaternion.clone();
    const endQuat = fansQuaternion.clone();
    const lookProgress = { t: 0 };

    const caseTimeline = gsap.timeline({
        scrollTrigger: {
            trigger: "#fans",
            start: "top bottom",
            end: "top 25%",
            scrub: true,
            markers: true,
            invalidateOnRefresh: true,// re-reads start values on resize/refresh
        }
    });

    caseTimeline
        .to(camera.position, {
            x: camera_position.fans.position.x,
            y: camera_position.fans.position.y,
            z: camera_position.fans.position.z,
            ease: "none"
        }, 0)
        .to(lookProgress, {
            t: 1,
            ease: "none",
            onUpdate: () => {
                camera.quaternion.copy(startQuat).slerp(endQuat, lookProgress.t);
            }
        }, 0)
        .to(pivot.rotation, {
            y: pivot.rotation.y + THREE.MathUtils.degToRad(50),
            // x:  THREE.MathUtils.degToRad(0),
            ease: "none"
        }, 0)
}

function initGPUScroll() {
    const gpuRotation = new THREE.Euler(
        camera_position.gpu.rotation.x,
        camera_position.gpu.rotation.y,
        camera_position.gpu.rotation.z,
        'XYZ'
    );

    const gpuQuaternion = new THREE.Quaternion()
        .setFromEuler(gpuRotation);
    // Captured AFTER the loader has set the camera, so start values are correct
    const startQuat = camera.quaternion.clone();
    const endQuat = gpuQuaternion.clone();
    const lookProgress = { t: 0 };

    const caseTimeline = gsap.timeline({
        scrollTrigger: {
            trigger: "#gpu",
            start: "top bottom",
            end: "top 25%",
            scrub: true,
            markers: true,
            invalidateOnRefresh: true,// re-reads start values on resize/refresh
        }
    });

    caseTimeline
        .to(camera.position, {
            x: camera_position.gpu.position.x,
            y: camera_position.gpu.position.y,
            z: camera_position.gpu.position.z,
            ease: "none"
        }, 0)
        .to(lookProgress, {
            t: 1,
            ease: "none",
            onUpdate: () => {
                camera.quaternion.copy(startQuat).slerp(endQuat, lookProgress.t);
            }
        }, 0)
        .to(pivot.rotation, {
            y: THREE.MathUtils.degToRad(80),
            x: THREE.MathUtils.degToRad(0),
            ease: "none"
        }, 0)
}

function initPowerUnitScroll() {
    const powerUnitRotation = new THREE.Euler(
        camera_position.power_unit.rotation.x,
        camera_position.power_unit.rotation.y,
        camera_position.power_unit.rotation.z,
        'XYZ'
    );

    const powerUnitQuaternion = new THREE.Quaternion()
        .setFromEuler(powerUnitRotation);

    // Captured AFTER the loader has set the camera, so start values are correct
    const startQuat = camera.quaternion.clone();
    const endQuat = powerUnitQuaternion.clone();
    const lookProgress = { t: 0 };

    const caseTimeline = gsap.timeline({
        scrollTrigger: {
            trigger: "#power_unit",
            start: "top bottom",
            end: "top 25%",
            scrub: true,
            markers: true,
            invalidateOnRefresh: true,// re-reads start values on resize/refresh
        }
    });

    caseTimeline
        .to(camera.position, {
            x: camera_position.power_unit.position.x,
            y: camera_position.power_unit.position.y,
            z: camera_position.power_unit.position.z,
            ease: "none"
        }, 0)
        .to(lookProgress, {
            t: 1,
            ease: "none",
            onUpdate: () => {
                camera.quaternion.copy(startQuat).slerp(endQuat, lookProgress.t);
            }
        }, 0)
        .to(pivot.rotation, {
            y: THREE.MathUtils.degToRad(125),
            ease: "none"
        }, 0);
}





function initCameraRig() {
    const rad = THREE.MathUtils.degToRad;

    const getQuaternion = (rotation) => {
        return new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
                rotation.x,
                rotation.y,
                rotation.z,
                "XYZ"
            )
        );
    };

    // Capture the initial camera state
    let previousPosition = camera.position.clone();
    let previousQuaternion = camera.quaternion.clone();
    let previousPivotRotation = pivot.rotation.clone();

    // Each section has its own destination
    function renderShots() {
        const mobileShots = [
            {
                selector: "#case",
                position: mobile_camera_position.case.position,
                rotation: mobile_camera_position.case.rotation,
                pivot: {
                    x: rad(-15),
                    y: rad(-60)
                }
            },
            {
                selector: "#gpu",
                position: mobile_camera_position.gpu.position,
                rotation: mobile_camera_position.gpu.rotation,
                pivot: { x: rad(0), y: rad(80) }
            },
            {
                selector: "#power_unit",
                position: mobile_camera_position.power_unit.position,
                rotation: mobile_camera_position.power_unit.rotation,
                pivot: { x: rad(0), y: rad(95) }
            },
            {
                selector: "#fans",
                position: mobile_camera_position.fans.position,
                rotation: mobile_camera_position.fans.rotation,
                pivot: { x: rad(0), y: rad(75) }
            },
            {
                selector: "#motherboard",
                position: mobile_camera_position.motherboard.position,
                rotation: mobile_camera_position.motherboard.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: motherBoardMaterials
            },
            {
                selector: "#cpu",
                position: mobile_camera_position.cpu.position,
                rotation: mobile_camera_position.cpu.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: cpuMaterials,
            },
            {
                selector: "#ram",
                position: mobile_camera_position.ram.position,
                rotation: mobile_camera_position.ram.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: ramStickMaterials,
            },
            {
                selector: "#ssd",
                position: mobile_camera_position.ssd.position,
                rotation: mobile_camera_position.ssd.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: ssdMaterials,
            }, {
                selector: "#creator",
                position: mobile_camera_position.creator.position,
                rotation: mobile_camera_position.creator.rotation,
                pivot: { x: rad(0), y: rad(90) },
            },

        ];
        const Pcshots = [
            {
                selector: "#case",
                position: camera_position.case.position,
                rotation: camera_position.case.rotation,
                pivot: {
                    x: rad(-15),
                    y: rad(-75)
                }
            },
            {
                selector: "#gpu",
                position: camera_position.gpu.position,
                rotation: camera_position.gpu.rotation,
                pivot: { x: rad(0), y: rad(80) }
            },
            {
                selector: "#power_unit",
                position: camera_position.power_unit.position,
                rotation: camera_position.power_unit.rotation,
                pivot: { x: rad(0), y: rad(125) }
            },
            {
                selector: "#fans",
                position: camera_position.fans.position,
                rotation: camera_position.fans.rotation,
                pivot: { x: rad(0), y: rad(140) }
            },
            {
                selector: "#motherboard",
                position: camera_position.motherboard.position,
                rotation: camera_position.motherboard.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: motherBoardMaterials
            },
            {
                selector: "#cpu",
                position: camera_position.cpu.position,
                rotation: camera_position.cpu.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: cpuMaterials,
            },
            {
                selector: "#ram",
                position: camera_position.ram.position,
                rotation: camera_position.ram.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: ramStickMaterials,
            },
            {
                selector: "#ssd",
                position: camera_position.ssd.position,
                rotation: camera_position.ssd.rotation,
                pivot: { x: rad(0), y: rad(60) },
                materials: ssdMaterials,
            }, {
                selector: "#creator",
                position: camera_position.creator.position,
                rotation: camera_position.creator.rotation,
                pivot: { x: rad(0), y: rad(90) },
            },

        ];
        return isMobile() ? mobileShots : Pcshots;
    }

    const shots = renderShots()

    // let startPosition
    // let endPosition
    // let startQuaternion
    // let endQuaternion
    // let startPivot
    // let endPivot

    const cameraShots = shots.filter((shot) =>
        ["#case", "#gpu", "#power_unit", "#fans"].includes(shot.selector)
    );

    cameraShots.forEach((shot) => {
        const startPosition = previousPosition.clone();
        const endPosition = shot.position;

        const startQuaternion = previousQuaternion.clone();
        const endQuaternion = getQuaternion(shot.rotation);

        const startPivot = previousPivotRotation.clone();
        const endPivot = {
            x: shot.pivot.x,
            y: shot.pivot.y,
            z: startPivot.z
        };

        const rotationProgress = { value: 0 };

        const tl = gsap.timeline({
            scrollTrigger: {
                trigger: shot.selector,
                start: "top bottom",
                end: "top 50%",
                scrub: 1,
                // markers: true
            }
        });

        // Camera position
        tl.fromTo(camera.position,
            {
                x: startPosition.x,
                y: startPosition.y,
                z: startPosition.z
            },
            {
                x: endPosition.x,
                y: endPosition.y,
                z: endPosition.z,
                ease: "none",
                immediateRender: false
            },
            0
        );

        // Camera rotation
        tl.fromTo(rotationProgress,
            { value: 0 },
            {
                value: 1,
                ease: "none",
                onUpdate: () => {
                    camera.quaternion.copy(startQuaternion).slerp(
                        endQuaternion,
                        rotationProgress.value
                    );
                },
                immediateRender: false
            },
            0
        );

        // PC model rotation
        tl.fromTo(pivot.rotation,
            {
                x: startPivot.x,
                y: startPivot.y,
                z: startPivot.z
            },
            {
                x: endPivot.x,
                y: endPivot.y,
                z: endPivot.z,
                ease: "none",
                immediateRender: false
            },
            0
        );

        // The next section starts where this one finishes
        previousPosition = new THREE.Vector3(
            endPosition.x,
            endPosition.y,
            endPosition.z
        );

        previousQuaternion.copy(endQuaternion);

        previousPivotRotation.set(
            endPivot.x,
            endPivot.y,
            endPivot.z
        );
    });

    const otherShots = shots.filter((shot) =>
        ["#motherboard", "#cpu",].includes(shot.selector)
    );
    otherShots.forEach((shot) => {
        // PcMaterials.opacity = 1;


        const startPosition = previousPosition.clone();
        const endPosition = shot.position;

        const startQuaternion = previousQuaternion.clone();
        const endQuaternion = getQuaternion(shot.rotation);

        const startPivot = previousPivotRotation.clone();
        const endPivot = {
            x: shot.pivot.x,
            y: shot.pivot.y,
            z: startPivot.z
        };

        const rotationProgress = { value: 0 };

        const tl = gsap.timeline({
            scrollTrigger: {
                trigger: shot.selector,
                start: "top bottom",
                end: "top 50%",
                scrub: 1,
                // markers: true,
                // onEnter: () => {
                //     if (shot.selector === "#cpu" && cpuMaterials) {
                //         cpuMaterials.forEach((mat) => {
                //             mat.transparent = false;
                //             mat.needsUpdate = true;
                //         });
                //     }
                // },
                // onLeave: () => {
                //     if (shot.selector === "#cpu" && cpuMaterials) {
                //         cpuMaterials.forEach((mat) => {
                //             mat.transparent = true;
                //             mat.needsUpdate = true;
                //         });
                //     }
                // },
                // onEnterBack: () => {
                //     if (shot.selector === "#cpu" && cpuMaterials) {
                //         cpuMaterials.forEach((mat) => {
                //             mat.transparent = false;
                //             mat.needsUpdate = true;
                //         });
                //     }
                // },
                // onLeaveBack: () => {
                //     if (shot.selector === "#cpu" && cpuMaterials) {
                //         cpuMaterials.forEach((mat) => {
                //             mat.transparent = true;
                //             mat.needsUpdate = true;
                //         });
                //     }
                // }
            }
        });

        // Ensure RAM light stays off during CPU and Motherboard shots
        if (ramLight) {
            tl.to(ramLight, {
                intensity: 0,
                ease: "none"
            }, 0);
        }

        // Camera position
        tl.fromTo(camera.position,
            {
                x: startPosition.x,
                y: startPosition.y,
                z: startPosition.z
            },
            {
                x: endPosition.x,
                y: endPosition.y,
                z: endPosition.z,
                ease: "none",
                immediateRender: false
            },
            0
        );

        // Camera rotation
        tl.fromTo(rotationProgress,
            { value: 0 },
            {
                value: 1,
                ease: "none",
                onUpdate: () => {
                    camera.quaternion.copy(startQuaternion).slerp(
                        endQuaternion,
                        rotationProgress.value
                    );
                },
                immediateRender: false
            },
            0
        );

        // PC model rotation
        tl.fromTo(pivot.rotation,
            {
                x: startPivot.x,
                y: startPivot.y,
                z: startPivot.z
            },
            {
                x: endPivot.x,
                y: endPivot.y,
                z: endPivot.z,
                ease: "none",
                immediateRender: false
            },
            0
        );
        if (shot.selector != "#motherboard") {
            tl.to(motherBoardMaterials, {
                opacity: 0.05,
                ease: "none"
            }, 0);
        }

        if (shot.selector != "#cpu") {
            tl.to(cpuMaterials, {
                opacity: 0,
                ease: "none"
            }, 0);
        }

        if (shot.selector != "#ram" && ramStickMaterials) {
            tl.to(ramStickMaterials, {
                opacity: 0,
                ease: "none"
            }, 0);
        }
        tl.to(PcMaterials, {
            opacity: 0.0009,
            ease: "none",
        }, 0)
        tl.to(shot.materials, {
            opacity: 1,
            ease: "none",

        }, 0);

        // The next section starts where this one finishes
        previousPosition = new THREE.Vector3(
            endPosition.x,
            endPosition.y,
            endPosition.z
        );

        previousQuaternion.copy(endQuaternion);

        previousPivotRotation.set(
            endPivot.x,
            endPivot.y,
            endPivot.z
        );
    });

    const ramShot = shots.filter((shot) =>
        ["#ram"].includes(shot.selector)
    );

    ramShot.forEach((shot) => {
        const startPosition = previousPosition.clone();
        const endPosition = shot.position;

        const startQuaternion = previousQuaternion.clone();
        const endQuaternion = getQuaternion(shot.rotation);

        const startPivot = previousPivotRotation.clone();
        const endPivot = {
            x: shot.pivot.x,
            y: shot.pivot.y,
            z: startPivot.z
        };

        const rotationProgress = { value: 0 };

        const tl = gsap.timeline({
            scrollTrigger: {
                trigger: shot.selector,
                start: "top bottom",
                end: "top 50%",
                scrub: 1,
                // markers: true,
                onEnter: () => {
                    // Switch to non-transparent cleanly with shader recompilation
                    if (ramStickMaterials) {
                        ramStickMaterials.forEach((mat) => {
                            mat.transparent = false;
                            mat.needsUpdate = true;
                        });
                    }
                },
                onLeave: () => {
                    if (ramLight) ramLight.intensity = 0;
                    // if (ramStickMaterials) {
                    //     ramStickMaterials.forEach((mat) => {
                    //         mat.transparent = true;
                    //         mat.needsUpdate = true;
                    //     });
                    // }
                },
                onEnterBack: () => {
                    if (ramStickMaterials) {
                        ramStickMaterials.forEach((mat) => {
                            mat.transparent = false;
                            mat.needsUpdate = true;
                        });
                    }
                },
                onLeaveBack: () => {
                    if (ramLight) ramLight.intensity = 0;
                    if (ramStickMaterials) {
                        ramStickMaterials.forEach((mat) => {
                            mat.transparent = true;
                            mat.needsUpdate = true;
                        });
                    }
                }
            }
        });

        // Activate RAM light gently during the RAM shot timeline (avoiding blown-out specular reflection)
        if (ramLight) {
            tl.fromTo(ramLight,
                { intensity: 0 },
                {
                    intensity: 5,
                    ease: "none",
                    immediateRender: false
                },
                0
            );
        }


        // Camera position
        tl.fromTo(camera.position,
            {
                x: startPosition.x,
                y: startPosition.y,
                z: startPosition.z
            },
            {
                x: endPosition.x,
                y: endPosition.y,
                z: endPosition.z,
                ease: "none",
                immediateRender: false
            },
            0
        );

        // Camera rotation
        tl.fromTo(rotationProgress,
            { value: 0 },
            {
                value: 1,
                ease: "none",
                onUpdate: () => {
                    camera.quaternion.copy(startQuaternion).slerp(
                        endQuaternion,
                        rotationProgress.value
                    );
                },
                immediateRender: false
            },
            0
        );

        // PC model rotation
        tl.fromTo(pivot.rotation,
            {
                x: startPivot.x,
                y: startPivot.y,
                z: startPivot.z
            },
            {
                x: endPivot.x,
                y: endPivot.y,
                z: endPivot.z,
                ease: "none",
                immediateRender: false
            },
            0
        );
        if (shot.selector != "#motherboard") {
            tl.to(motherBoardMaterials, {
                opacity: 0.005,
                ease: "none"
            }, 0);
        }

        if (shot.selector != "#cpu") {
            tl.to(cpuMaterials, {
                opacity: 0,
                ease: "none"
            }, 0);
        }

        if (shot.selector != "#ram" && ramStickMaterials) {
            tl.to(ramStickMaterials, {
                opacity: 0,
                ease: "none"
            }, 0);
        }
        tl.to(PcMaterials, {
            opacity: 0.005,
            ease: "none",
        }, 0)
            .to(shot.materials, {
                opacity: 1,
                ease: "none",
            }, 0);

        // Best way to animate a model's position relatively using a GSAP timeline:
        // Use GSAP's relative string syntax ("+=value" / "-=value")
        if (ramStickModel) {
            tl.from(ramStickModel.position, {
                y: "+=0.3", // Relative offset: starts 0.3 units offset and animates into place
                ease: "none"
            }, 0);
        }
        // The next section starts where this one finishes
        previousPosition = new THREE.Vector3(
            endPosition.x,
            endPosition.y,
            endPosition.z
        );

        previousQuaternion.copy(endQuaternion);

        previousPivotRotation.set(
            endPivot.x,
            endPivot.y,
            endPivot.z
        );
    });

    const ssdShot = shots.filter((shot) =>
        ["#ssd"].includes(shot.selector)
    );
    ssdShot.forEach((shot) => {
        // PcMaterials.opacity = 1;


        const startPosition = previousPosition.clone();
        const endPosition = shot.position;

        const startQuaternion = previousQuaternion.clone();
        const endQuaternion = getQuaternion(shot.rotation);

        const startPivot = previousPivotRotation.clone();
        const endPivot = {
            x: shot.pivot.x,
            y: shot.pivot.y,
            z: startPivot.z
        };

        const rotationProgress = { value: 0 };

        const tl = gsap.timeline({
            scrollTrigger: {
                trigger: shot.selector,
                start: "top bottom",
                end: "top 50%",
                scrub: 1,
                // markers: true,
            }
        });
        // Camera position
        tl.fromTo(camera.position,
            {
                x: startPosition.x,
                y: startPosition.y,
                z: startPosition.z
            },
            {
                x: endPosition.x,
                y: endPosition.y,
                z: endPosition.z,
                ease: "none",
                immediateRender: false
            },
            0
        );

        // Camera rotation
        tl.fromTo(rotationProgress,
            { value: 0 },
            {
                value: 1,
                ease: "none",
                onUpdate: () => {
                    camera.quaternion.copy(startQuaternion).slerp(
                        endQuaternion,
                        rotationProgress.value
                    );
                },
                immediateRender: false
            },
            0
        );

        // PC model rotation
        tl.fromTo(pivot.rotation,
            {
                x: startPivot.x,
                y: startPivot.y,
                z: startPivot.z
            },
            {
                x: endPivot.x,
                y: endPivot.y,
                z: endPivot.z,
                ease: "none",
                immediateRender: false
            },
            0
        );
        tl.to(PcMaterials, {
            opacity: 0.0005,
            ease: "none",
        }, 0)
            .to(shot.materials, {
                opacity: 1,
                ease: "none",

            }, 0);

        // The next section starts where this one finishes
        previousPosition = new THREE.Vector3(
            endPosition.x,
            endPosition.y,
            endPosition.z
        );

        previousQuaternion.copy(endQuaternion);

        previousPivotRotation.set(
            endPivot.x,
            endPivot.y,
            endPivot.z
        );
    });

    const creatorShot = shots.filter((shot) =>
        ["#creator"].includes(shot.selector))
    creatorShot.forEach((shot) => {
        const startPosition = previousPosition.clone();
        const endPosition = shot.position;


        const startQuaternion = previousQuaternion.clone();
        const endQuaternion = getQuaternion(shot.rotation);

        const startPivot = previousPivotRotation.clone();
        const endPivot = {
            x: shot.pivot.x,
            y: shot.pivot.y,
            z: startPivot.z
        };

        const rotationProgress = { value: 0 };

        const tl = gsap.timeline({
            scrollTrigger: {
                trigger: shot.selector,
                start: "25% bottom",
                end: "25% 50%",
                scrub: 1,
                onEnter: () => {
                    // Switch to non-transparent cleanly with shader recompilation
                    // if (PcMaterials) {
                    //     PcMaterials.forEach((mat) => {
                    //         mat.transparent = false;
                    //         mat.needsUpdate = true;
                    //     });
                    // }
                },
                onLeave: () => {
                    if (PcMaterials) {
                        PcMaterials.forEach((mat) => {
                            mat.transparent = true;
                            mat.needsUpdate = true;
                        });
                    }
                },
                onEnterBack: () => {
                    //  if (PcMaterials) {
                    //       PcMaterials.forEach((mat) => {
                    //            mat.transparent = false;
                    //             mat.needsUpdate = true;
                    //          });
                    //       }
                },
                onLeaveBack: () => {

                    if (PcMaterials) {
                        PcMaterials.forEach((mat) => {
                            mat.transparent = true;
                            mat.needsUpdate = true;
                        });
                    }
                }

                // markers: true,
            }
        });
        // Camera position
        tl.fromTo(camera.position,
            {
                x: startPosition.x,
                y: startPosition.y,
                z: startPosition.z
            },
            {
                x: endPosition.x,
                y: endPosition.y,
                z: endPosition.z,
                ease: "none",
                immediateRender: false
            },
            0
        );

        // Camera rotation
        tl.fromTo(rotationProgress,
            { value: 0 },
            {
                value: 1,
                ease: "none",
                onUpdate: () => {
                    camera.quaternion.copy(startQuaternion).slerp(
                        endQuaternion,
                        rotationProgress.value
                    );
                    setPcVisibility(rotationProgress.value);
                },
                immediateRender: false
            },
            0
        );

        // PC model rotation
        tl.fromTo(pivot.rotation,
            {
                x: startPivot.x,
                y: startPivot.y,
                z: startPivot.z
            },
            {
                x: endPivot.x,
                y: endPivot.y,
                z: endPivot.z,
                ease: "none",
                immediateRender: false
            },
            0
        );


        // The next section starts where this one finishes
        previousPosition = new THREE.Vector3(
            endPosition.x,
            endPosition.y,
            endPosition.z
        );

        previousQuaternion.copy(endQuaternion);

        previousPivotRotation.set(
            endPivot.x,
            endPivot.y,
            endPivot.z
        );
    });







}
